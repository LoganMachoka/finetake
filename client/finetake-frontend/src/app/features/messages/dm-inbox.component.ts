
import { Component } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { DmSidebarComponent } from '../dm-sidebar/dm-sidebar.component';
import { DmChatComponent } from '../dm-chat/dm-chat.component';

@Component({
  selector: 'ft-dm-inbox',
  standalone: true,
  imports: [CommonModule, DmSidebarComponent, DmChatComponent],
  template: `
  <section
    class="grid min-h-[500px] h-[calc(100vh-160px)] grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]"
  >
    <!-- Conversations sidebar -->
    <app-dm-sidebar
      (openChat)="openConversation($event)"
    />

    <!-- Active conversation -->
    <div
      class="min-w-0 min-h-0 overflow-hidden rounded-2xl border border-ink/10 bg-white"
    >
      @if (selectedConversationId || selectedParticipantId) {
        <app-dm-chat
          [conversationId]="selectedConversationId"
          [participantId]="selectedParticipantId"
          displayMode="panel"
        />
      } @else {
        <div
          class="flex h-full min-h-[500px] flex-col items-center justify-center p-8 text-center"
        >
          <span class="material-icons mb-3 text-4xl text-ink/30">
            forum
          </span>

          <h2 class="font-semibold text-ink">
            Your messages
          </h2>

          <p class="mt-2 text-sm text-gray-500">
            Select a conversation to start chatting.
          </p>
        </div>
      }
    </div>
  </section>
`,
})
export class DmInboxComponent {
  selectedConversationId?: string;
  selectedParticipantId?: string;

  constructor(private route: ActivatedRoute) {
    this.route.queryParamMap.subscribe(params => {
      const userId = params.get('userId');

      if (userId) {
        this.selectedConversationId = undefined;
        this.selectedParticipantId = userId;
      } else {
        this.selectedParticipantId = undefined;
      }
    });
  }

  openConversation(conversationId: string): void {
    console.log('[DmInbox] openConversation', conversationId);
    this.selectedParticipantId = undefined;
    this.selectedConversationId = conversationId;
  }
}
