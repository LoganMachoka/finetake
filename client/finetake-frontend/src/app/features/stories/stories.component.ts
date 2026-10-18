import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { CreateStoryDto, Story, StoryFeedGroup } from '../../core/models/story.model';
import { StoriesService } from '../../core/services/stories.service';
import { AuthService } from '../../core/services/auth.service';
import { Toast } from '../../core/services/toast.service';

const IMAGE_DURATION_MS = 6000;
const TAP_THRESHOLD_MS = 200;
const MAX_FILE_BYTES = 50 * 1024 * 1024;

@Component({
  selector: 'app-stories',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, RouterLink],
  templateUrl: './stories.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class StoriesComponent implements OnInit, OnDestroy {
  private readonly storiesService = inject(StoriesService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(Toast);
  private readonly destroy$ = new Subject<void>();

  /** true when rendered inside another page (e.g. the home feed) */
  readonly embedded = input(false);

  @ViewChild('fileInput') private fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('viewerVideo') private viewerVideo?: ElementRef<HTMLVideoElement>;

  // Shared state
  readonly feed = this.storiesService.feed;
  readonly myStories = this.storiesService.myStories;
  readonly loading = this.storiesService.loading;

  // Unseen authors first
  readonly sortedFeed = computed(() =>
    [...this.feed()].sort((a, b) => Number(this.isGroupSeen(a)) - Number(this.isGroupSeen(b)))
  );

  // Composer state
  readonly composerOpen = signal(false);
  readonly dragging = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  readonly previewUrl = signal<string | null>(null);
  readonly pendingDelete = signal<Story | null>(null);

  // Viewer state (snapshot of the feed order at open time)
  private readonly queue = signal<StoryFeedGroup[]>([]);
  readonly queueIndex = signal(0);
  readonly activeStoryIndex = signal(0);
  readonly progress = signal(0);
  readonly paused = signal(false);
  readonly muted = signal(true);
  readonly viewingOwn = signal(false);

  readonly activeGroup = computed(() => this.queue()[this.queueIndex()] ?? null);
  readonly activeStory = computed<Story | null>(
    () => this.activeGroup()?.stories[this.activeStoryIndex()] ?? null
  );

  private rafId = 0;
  private pressStartedAt = 0;

  readonly storyForm = this.fb.nonNullable.group({
    caption: ['', [Validators.maxLength(500)]],
    file: [null as File | null, [Validators.required, this.fileValidator]],
  });

  // ───────────────────────── lifecycle ─────────────────────────
  ngOnInit(): void {
    this.loadFeed();
    if (this.auth.isAuthed()) this.loadMyStories();
  }

  ngOnDestroy(): void {
    this.stopTimer();
    this.unlockScroll();
    this.revokePreview();
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ───────────────────────── data ─────────────────────────
  // When embedded (home feed) the tray is secondary content, so load failures stay silent.
  loadFeed(): void {
    this.storiesService
      .getFeed()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        error: (e) => {
          if (!this.embedded()) this.toast.error(e, e?.message || 'Could not load stories.');
        },
      });
  }

  loadMyStories(): void {
    this.storiesService
      .getMyStories()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        error: (e) => {
          if (!this.embedded()) this.toast.error(e, e?.message || 'Could not load your stories.');
        },
      });
  }

  private requireAuth(): boolean {
    if (this.auth.isAuthed()) return true;
    this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }

  // ───────────────────────── composer ─────────────────────────
  openComposer(): void {
    if (!this.requireAuth()) return;
    this.composerOpen.set(true);
  }

  closeComposer(): void {
    if (this.uploadProgress() !== null) return; // don't close mid-upload
    this.composerOpen.set(false);
    this.resetForm();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setFile(input.files?.[0] ?? null);
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    this.setFile(e.dataTransfer?.files?.[0] ?? null);
  }

  private setFile(file: File | null): void {
    this.revokePreview();
    this.storyForm.patchValue({ file });
    this.storyForm.controls.file.markAsTouched();

    if (file && (file.type.startsWith('image/') || file.type.startsWith('video/'))) {
      this.previewUrl.set(URL.createObjectURL(file));
    }
  }

  removeFile(): void {
    this.setFile(null);
    if (this.fileInput) this.fileInput.nativeElement.value = '';
  }

  submit(): void {
    if (this.storyForm.invalid) {
      this.storyForm.markAllAsTouched();
      return;
    }

    const { caption, file } = this.storyForm.getRawValue();
    if (!file) return;

    const dto: CreateStoryDto = { caption: caption?.trim() || undefined, file };
    this.uploadProgress.set(0);

    this.storiesService
      .createStoryWithProgress(dto, (p) => this.uploadProgress.set(p))
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.uploadProgress.set(null);
          this.toast.show('Story published!');
          this.composerOpen.set(false);
          this.resetForm();
          this.loadFeed();
          this.loadMyStories();
        },
        error: (e) => {
          this.uploadProgress.set(null);
          this.toast.error(e, e?.message || 'Could not publish your story.');
        },
      });
  }

  resetForm(): void {
    this.storyForm.reset({ caption: '', file: null });
    this.revokePreview();
    if (this.fileInput) this.fileInput.nativeElement.value = '';
  }

  // ───────────────────────── delete ─────────────────────────
  askDelete(story: Story, event: Event): void {
    event.stopPropagation();
    if (this.activeStory()) this.setPaused(true); // pause viewer behind the dialog
    this.pendingDelete.set(story);
  }

  cancelDelete(): void {
    this.pendingDelete.set(null);
    if (this.activeStory()) this.setPaused(false);
  }

  confirmDelete(): void {
    const story = this.pendingDelete();
    if (!story) return;
    this.pendingDelete.set(null);
    if (this.viewingOwn()) this.closeViewer();

    this.storiesService
      .deleteStory(story.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.toast.show('Story deleted.');
          this.loadFeed();
          this.loadMyStories();
        },
        error: (e) => this.toast.error(e, e?.message || 'Could not delete the story.'),
      });
  }

  // ───────────────────────── viewer ─────────────────────────
  openGroup(group: StoryFeedGroup): void {
    this.viewingOwn.set(false);
    const snapshot = this.sortedFeed();
    const qi = Math.max(snapshot.findIndex((g) => g.author.id === group.author.id), 0);
    this.queue.set(snapshot);
    this.queueIndex.set(qi);
    this.goToStory(this.firstUnseenIndex(snapshot[qi]));
    document.body.style.overflow = 'hidden';
  }

  openMyStories(): void {
    if (!this.requireAuth()) return;
    const mine = this.myStories();
    if (!mine.length) {
      this.openComposer();
      return;
    }
    const group = { author: mine[0].author, stories: mine } as StoryFeedGroup;
    this.viewingOwn.set(true); // must be set before goToStory → markViewed
    this.queue.set([group]);
    this.queueIndex.set(0);
    this.goToStory(0);
    document.body.style.overflow = 'hidden';
  }

  closeViewer(): void {
    this.stopTimer();
    this.queue.set([]);
    this.activeStoryIndex.set(0);
    this.progress.set(0);
    this.paused.set(false);
    this.viewingOwn.set(false);
    this.unlockScroll();
  }

  nextStory(): void {
    const group = this.activeGroup();
    if (!group) return;

    const next = this.activeStoryIndex() + 1;
    if (next < group.stories.length) {
      this.goToStory(next);
      return;
    }

    // Move to the next author, or close at the very end
    const nextGroupIdx = this.queueIndex() + 1;
    if (nextGroupIdx < this.queue().length) {
      this.queueIndex.set(nextGroupIdx);
      this.goToStory(0);
    } else {
      this.closeViewer();
    }
  }

  prevStory(): void {
    const idx = this.activeStoryIndex();
    if (idx > 0) {
      this.goToStory(idx - 1);
      return;
    }
    const prevGroupIdx = this.queueIndex() - 1;
    if (prevGroupIdx >= 0) {
      this.queueIndex.set(prevGroupIdx);
      this.goToStory(0);
    } else {
      this.goToStory(0); // restart
    }
  }

  private goToStory(index: number): void {
    this.activeStoryIndex.set(index);
    this.paused.set(false);
    this.markViewed(this.activeStory() ?? undefined);
    this.startTimer();
  }

  // Hold to pause, tap to navigate
  onPressStart(): void {
    this.pressStartedAt = performance.now();
    this.setPaused(true);
  }

  onPressEnd(e: PointerEvent, area: HTMLElement): void {
    this.setPaused(false);
    if (performance.now() - this.pressStartedAt > TAP_THRESHOLD_MS) return; // was a hold
    const rect = area.getBoundingClientRect();
    const x = e.clientX - rect.left;
    x < rect.width / 3 ? this.prevStory() : this.nextStory();
  }

  onPressCancel(): void {
    this.setPaused(false);
  }

  toggleMute(e: Event): void {
    e.stopPropagation();
    this.muted.update((m) => !m);
  }

  private setPaused(value: boolean): void {
    this.paused.set(value);
    const v = this.viewerVideo?.nativeElement;
    if (v) value ? v.pause() : void v.play().catch(() => {});
  }

  onVideoTime(e: Event): void {
    const v = e.target as HTMLVideoElement;
    if (v.duration) this.progress.set((v.currentTime / v.duration) * 100);
  }

  private startTimer(): void {
    this.stopTimer();
    this.progress.set(0);
    if (this.isVideo(this.activeStory())) return; // video drives its own progress

    let last = performance.now();
    const tick = (now: number) => {
      if (!this.paused()) {
        this.progress.update((p) => p + ((now - last) / IMAGE_DURATION_MS) * 100);
        if (this.progress() >= 100) {
          this.nextStory();
          return;
        }
      }
      last = now;
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopTimer(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private unlockScroll(): void {
    document.body.style.overflow = '';
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    // Delete dialog has priority over everything underneath it
    if (this.pendingDelete()) {
      if (e.key === 'Escape') this.cancelDelete();
      return;
    }

    if (this.activeStory()) {
      switch (e.key) {
        case 'ArrowRight': this.nextStory(); break;
        case 'ArrowLeft': this.prevStory(); break;
        case 'Escape': this.closeViewer(); break;
        case ' ': e.preventDefault(); this.setPaused(!this.paused()); break;
      }
    } else if (e.key === 'Escape' && this.composerOpen()) {
      this.closeComposer();
    }
  }

  private markViewed(story: Story | undefined): void {
    if (!story || story.viewed || this.viewingOwn() || !this.auth.isAuthed()) return;
    this.storiesService
      .recordView(story.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          // NOTE: requires `feed` to be a WritableSignal (as in your original code).
          this.feed.update((groups) =>
            groups.map((g) =>
              g.author.id === story.authorId
                ? {
                    ...g,
                    stories: g.stories.map((s) =>
                      s.id === story.id ? { ...s, viewed: true, viewCount: s.viewCount + 1 } : s
                    ),
                  }
                : g
            )
          );
        },
        error: () => undefined,
      });
  }

  // ───────────────────────── helpers ─────────────────────────
  isGroupSeen(group: StoryFeedGroup): boolean {
    return group.stories.every((s) => s.viewed);
  }

  private firstUnseenIndex(group: StoryFeedGroup | undefined): number {
    if (!group) return 0;
    const i = group.stories.findIndex((s) => !s.viewed);
    return i === -1 ? 0 : i;
  }

  isVideo(story: Story | null | undefined): boolean {
    return !!story?.media?.mime?.startsWith('video/');
  }

  isVideoFile(file: File | null | undefined): boolean {
    return !!file?.type.startsWith('video/');
  }

  initials(id: string): string {
    return (id ?? '?').slice(0, 2).toUpperCase();
  }

  timeAgo(value: string | Date): string {
    const s = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }

  timeLeft(expiresAt: string | Date): string {
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
  }

  formatBytes(bytes: number | null | undefined): string {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
  }

  private revokePreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set(null);
  }

  private fileValidator(control: AbstractControl): ValidationErrors | null {
    const file = control.value as File | null;
    if (!file) return { required: true };
    if (file.size > MAX_FILE_BYTES) return { maxSize: true };
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      return { mimeType: true };
    }
    return null;
  }
}