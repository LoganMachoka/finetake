import { RouterModule } from '@angular/router';
import {
  Component,
  Input,
  OnInit,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  ChangeDetectionStrategy,
  EventEmitter,
  Output,
  ChangeDetectorRef,
  ViewChild,
  ElementRef,
  HostBinding,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MessageAttachment, Conversation, ConversationMessage } from '../../core/models/models';
import { ConversationsService } from '../../core/services/conversations.service';
import { DmSocketService } from '../../core/services/dm-socket.service';
import { TimeAgoPipe } from '../../shared/ui';
import { AuthService } from '../../core/services/auth.service';

interface AttachmentUI {
  file: File;
  previewUrl?: string;
  progress?: number;
  uploadedUrl?: string;
  type: 'IMAGE' | 'VIDEO' | 'FILE';
}

interface MessageAttachmentUI extends MessageAttachment {
  progress?: number;
  previewUrl?: string;
}

@Component({
  selector: 'app-dm-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TimeAgoPipe],
  templateUrl: './dm-chat.component.html',
  styleUrls: ['./dm-chat.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DmChatComponent implements OnInit, OnChanges, OnDestroy {
  @Input() participantId?: string;
  @Input() conversationId?: string;
  @Output() close = new EventEmitter<void>();
  @Input() displayMode: 'popup' | 'panel' = 'popup';

  @ViewChild('messagesContainer')
  private messagesContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('editInput') private editInput?: ElementRef<HTMLTextAreaElement>;

  /** In panel mode the host element must fill its parent so h-full resolves. */
  @HostBinding('class.dm-host-panel')
  get isPanelMode(): boolean {
    return this.displayMode === 'panel';
  }

  conversation?: Conversation;
  messages: ConversationMessage[] = [];
  newMessage = '';

  participantName = '';
  participantImage = '';
  get myId(): string {
    return String(this.auth.user()?.id ?? '');
  }

  /** Component-lifetime subscriptions */
  private sub = new Subscription();
  /** Per-conversation subscriptions; recreated whenever inputs change */
  private convoSub = new Subscription();

  selectedAttachments: AttachmentUI[] = [];
  isTyping = false;
  typingUsers: string[] = [];
  showNewMessageButton = false;
  currentUserId: string | null = null;

  showDeleteModal = false;
  messageToDelete: ConversationMessage | null = null;

  showEditModal = false;
  editedMessage = '';
  editingMessageId: string | null = null;

  replyingTo: ConversationMessage | null = null;
  isChatVisible = true;
  previewFile: { url: string; type: string; name: string } | null = null;

  activeEmojiPicker: string | null = null;

  maxMessageLength = 50; // read more / read less threshold
  expandedMessages: Record<string, boolean> = {};

  openMenuId: string | null = null;

  constructor(
    private convos: ConversationsService,
    private socket: DmSocketService,
    private cdr: ChangeDetectorRef,
    private auth: AuthService
  ) {}

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['conversationId'] || changes['participantId']) {
      this.start();
    }
  }

  ngOnInit(): void {
    try {
      this.socket.connect();
    } catch (e) {
      console.error('[DmChat] socket.connect failed', e);
    }
  }

  ngOnDestroy(): void {
    if (this.conversation) this.socket.leave(this.conversation.id);
    this.convoSub.unsubscribe();
    this.sub.unsubscribe();

    this.selectedAttachments.forEach((a) => {
      if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
    });
  }

  /** (Re)initialise the chat for the current inputs. Public so it can be
   *  called manually if the parent creates this component dynamically. */
  start(): void {
    if (this.conversation) this.socket.leave(this.conversation.id);

    this.convoSub.unsubscribe();
    this.convoSub = new Subscription();
    this.conversation = undefined;
    this.messages = [];
    this.typingUsers = [];
    this.cdr.markForCheck();

    if (this.conversationId) this.loadConversation(this.conversationId);
    else if (this.participantId) this.createOrLoadConversation();
  }

  // ---------------------------------------------------------------------------
  // Conversation loading
  // ---------------------------------------------------------------------------

  private createOrLoadConversation(): void {
    this.convoSub.add(
      this.convos.createOneOnOne(this.participantId!).subscribe({
        next: (convo) => this.initConversation(convo),
        error: (err) => console.error('[DmChat] createOneOnOne failed', err),
      })
    );
  }

  private loadConversation(convoId: string): void {
    this.convoSub.add(
      this.convos.getConversation(convoId).subscribe({
        next: (convo) => this.initConversation(convo),
        error: (err) => console.error('[DmChat] getConversation failed', err),
      })
    );
  }

  private initConversation(convo: Conversation): void {
    this.conversation = convo;
    this.setupParticipantInfo(convo);
    this.joinAndLoad(convo.id);
    this.cdr.markForCheck();
  }

  private setupParticipantInfo(convo: Conversation): void {
    const other = convo.participants.find((p) => String(p.id) !== this.myId);
  
    this.participantName = other?.name || (other ? 'Unknown User' : 'User');
    this.participantImage =
      other?.profileImage || 'https://via.placeholder.com/40';
  
    this.cdr.markForCheck();
  }

  private joinAndLoad(convoId: string): void {
    this.socket.join(convoId);

    this.convoSub.add(
      this.convos.getMessages(convoId).subscribe({
        next: (msgs) => {
          this.messages = [...msgs].reverse();
          this.cdr.markForCheck();
          this.scrollToBottom();
        },
        error: (err) => console.error('[DmChat] getMessages failed', err),
      })
    );

    this.convoSub.add(
      this.socket.onMessage().subscribe((msg) => {
        if (!this.conversation) return;
        if (String(msg.conversationId) !== String(this.conversation.id)) return;

        // Already have it (HTTP response or earlier broadcast)
        if (this.messages.some((m) => m.id === msg.id)) return;
        // My own messages are reconciled by the HTTP response
        if (this.isMyMessage(msg)) return;

        const wasNearBottom = this.isNearBottom();
        this.messages = [...this.messages, msg];
        this.cdr.markForCheck();

        if (wasNearBottom) this.scrollToBottom();
        else this.showNewMessageButton = true;
      })
    );

    this.convoSub.add(
      this.socket.onTyping().subscribe((event) => {
        if (!this.conversation) return;
        if (String(event.conversationId) !== String(this.conversation.id)) return;
        if (String(event.userId) === this.myId) return;

        this.typingUsers = event.typing
          ? [...new Set([...this.typingUsers, event.userId])]
          : this.typingUsers.filter((id) => id !== event.userId);
        this.cdr.markForCheck();

        if (event.typing) {
          if (this.isNearBottom()) this.scrollToBottom();
          else this.showNewMessageButton = true;
        }
      })
    );
  }

  // ---------------------------------------------------------------------------
  // Attachments
  // ---------------------------------------------------------------------------

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files) return;

    const newAttachments: AttachmentUI[] = Array.from(input.files).map((file) => {
      let previewUrl: string | undefined;
      let type: 'IMAGE' | 'VIDEO' | 'FILE' = 'FILE';
      if (file.type.startsWith('image/')) {
        previewUrl = URL.createObjectURL(file);
        type = 'IMAGE';
      } else if (file.type.startsWith('video/')) {
        previewUrl = URL.createObjectURL(file);
        type = 'VIDEO';
      }
      return { file, previewUrl, type, progress: 0 };
    });

    this.selectedAttachments.push(...newAttachments);
    input.value = ''; // allow re-selecting the same file
    this.cdr.markForCheck();
  }

  removeAttachment(index: number): void {
    const att = this.selectedAttachments[index];
    if (att.previewUrl) URL.revokeObjectURL(att.previewUrl);
    this.selectedAttachments.splice(index, 1);
    this.cdr.markForCheck();
  }

  isImageType(type?: string): boolean {
    return (type ?? '').toLowerCase().startsWith('image');
  }

  isVideoType(type?: string): boolean {
    return (type ?? '').toLowerCase().startsWith('video');
  }

  openFilePreview(attachment: MessageAttachment): void {
    this.previewFile = {
      url: attachment.url,
      type: attachment.type,
      name: attachment.name,
    };
    this.cdr.markForCheck();
  }

  closeFilePreview(): void {
    if (this.previewFile) {
      this.previewFile = null;
      this.cdr.markForCheck();
    }
  }

  // ---------------------------------------------------------------------------
  // Send
  // ---------------------------------------------------------------------------

  sendMessage(): void {
    if (!this.newMessage.trim() && this.selectedAttachments.length === 0) return;
    if (!this.conversation) {
      console.error('[DmChat] sendMessage error: conversation is undefined or invalid.');
      return;
    }

    const convoId = this.conversation.id;
    const content = this.newMessage.trim();
    const files = this.selectedAttachments.map((a) => a.file);
    const previewUrls = this.selectedAttachments
      .map((a) => a.previewUrl)
      .filter((u): u is string => !!u);

    const tempMsg: ConversationMessage = {
      id: 'temp-' + Date.now(),
      conversationId: convoId,
      content,
      attachments: this.selectedAttachments.map((a) => ({
        name: a.file.name,
        type: a.file.type,
        url: a.previewUrl || '',
        progress: 0,
      })) as MessageAttachmentUI[],
      createdAt: new Date().toISOString(),
      senderId: this.myId,
      sender: {
        id: this.myId,
        name: this.auth.user()?.displayName ?? 'You',
      },
    };

    this.messages = [...this.messages, tempMsg];
    this.newMessage = '';
    this.selectedAttachments = [];
    this.cdr.markForCheck();
    this.scrollToBottom();

    // Persist over HTTP only. The server broadcasts to the room after saving.
    this.convoSub.add(
      this.convos
        .sendMessageWithFiles(convoId, content, files, (progress) => {
          tempMsg.attachments?.forEach((a) => (a.progress = progress));
          this.cdr.markForCheck();
        })
        .subscribe({
          next: (saved) => {
            // The socket broadcast can beat the HTTP response; avoid duplicates.
            const alreadyThere = this.messages.some((m) => m.id === saved.id);
            this.messages = alreadyThere
              ? this.messages.filter((m) => m.id !== tempMsg.id)
              : this.messages.map((m) => (m.id === tempMsg.id ? saved : m));
            previewUrls.forEach((u) => URL.revokeObjectURL(u));
            this.cdr.markForCheck();
          },
          error: (err) => {
            console.error('[DmChat] sendMessage error', err);
            this.messages = this.messages.filter((m) => m.id !== tempMsg.id);
            previewUrls.forEach((u) => URL.revokeObjectURL(u));
            // Don't silently lose the user's text
            if (!this.newMessage) this.newMessage = content;
            this.cdr.markForCheck();
          },
        })
    );

    this.isTyping = false;
    this.socket.sendTyping(convoId, false);
  }

  /** Enter sends, Shift+Enter inserts a newline. */
  onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.sendMessage();
  }

  onInputChange(): void {
    if (!this.conversation) return;
    const typing = !!this.newMessage.trim();
    if (typing !== this.isTyping) {
      this.isTyping = typing;
      this.socket.sendTyping(this.conversation.id, typing);
    }
  }

  // ---------------------------------------------------------------------------
  // Scrolling
  // ---------------------------------------------------------------------------

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messagesContainer?.nativeElement;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
      this.showNewMessageButton = false;
      this.cdr.markForCheck();
    }, 50);
  }

  private isNearBottom(): boolean {
    const el = this.messagesContainer?.nativeElement;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 100;
  }

  jumpToBottom(): void {
    this.scrollToBottom();
  }

  // ---------------------------------------------------------------------------
  // Message helpers & actions
  // ---------------------------------------------------------------------------

  trackById(_: number, m: ConversationMessage): string {
    return m.id;
  }

  /** Single source of truth for "is this mine" (left/right side + edit/delete). */
  isMyMessage(m: ConversationMessage): boolean {
    if (!this.myId) return false;
    return String(m.senderId ?? m.sender?.id ?? '') === this.myId;
  }

  /** Optimistic message that hasn't been saved by the server yet. */
  isPending(m: ConversationMessage): boolean {
    return String(m.id).startsWith('temp-');
  }

  openEditModal(message: ConversationMessage): void {
    if (!this.isMyMessage(message) || this.isPending(message)) return;
    this.editedMessage = message.content;
    this.editingMessageId = message.id;
    this.showEditModal = true;
    this.cdr.markForCheck();
    setTimeout(() => this.editInput?.nativeElement.focus(), 0);
  }

  cancelEdit(): void {
    this.showEditModal = false;
    this.editedMessage = '';
    this.editingMessageId = null;
    this.cdr.markForCheck();
  }

  saveEdit(): void {
    if (!this.editingMessageId || !this.editedMessage.trim()) return;
    const id = this.editingMessageId;
    const updatedContent = this.editedMessage.trim();

    this.convos.editMessage(id, updatedContent).subscribe({
      next: (res) => {
        // Merge: the PATCH response has no `sender`, so don't replace wholesale
        this.messages = this.messages.map((m) =>
          m.id === id ? { ...m, ...res } : m
        );
        this.cancelEdit();
      },
      error: (err) => {
        console.error('[DmChat] edit failed', err);
        this.cancelEdit();
      },
    });
  }

  openDeleteModal(message: ConversationMessage): void {
    if (!this.isMyMessage(message) || this.isPending(message)) return;
    this.messageToDelete = message;
    this.showDeleteModal = true;
    this.cdr.markForCheck();
  }

  cancelDelete(): void {
    this.showDeleteModal = false;
    this.messageToDelete = null;
    this.cdr.markForCheck();
  }

  confirmDelete(): void {
    const target = this.messageToDelete;
    if (!target) return;

    this.convos.deleteMessage(target.id).subscribe({
      next: () => {
        this.messages = this.messages.filter((m) => m.id !== target.id);
        this.cancelDelete();
      },
      error: (err) => {
        console.error('[DmChat] delete failed', err);
        this.cancelDelete();
      },
    });
  }

  replyToMessage(message: ConversationMessage): void {
    this.replyingTo = message;
  }

  cancelReply(): void {
    this.replyingTo = null;
  }

  // ---------------------------------------------------------------------------
  // Read more / less
  // ---------------------------------------------------------------------------

  shouldShowReadMore(content: string): boolean {
    return !!content && content.length > this.maxMessageLength;
  }

  getMessageDisplay(content: string, messageId: string): string {
    if (!this.shouldShowReadMore(content)) return content;
    return this.expandedMessages[messageId]
      ? content
      : content.substring(0, this.maxMessageLength) + '...';
  }

  toggleReadMore(messageId: string): void {
    this.expandedMessages[messageId] = !this.expandedMessages[messageId];
    this.cdr.markForCheck();
  }

  // ---------------------------------------------------------------------------
  // Emoji
  // ---------------------------------------------------------------------------

  addEmoji(emoji: string): void {
    this.newMessage += emoji;
    this.activeEmojiPicker = null;
    this.onInputChange();
    this.cdr.markForCheck();
  }

  toggleEmojiPicker(target = 'input'): void {
    this.activeEmojiPicker = this.activeEmojiPicker === target ? null : target;
    this.cdr.markForCheck();
  }

  toggleMessageMenu(messageId: string, event: Event): void {
    event.stopPropagation();
    this.openMenuId = this.openMenuId === messageId ? null : messageId;
    this.cdr.markForCheck();
  }
  
  /** Closes the 3-dot menu when clicking anywhere else. */
  @HostListener('document:click')
  closeMessageMenu(): void {
    if (this.openMenuId !== null) {
      this.openMenuId = null;
      this.cdr.markForCheck();
    }
  }
}