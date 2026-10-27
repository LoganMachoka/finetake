import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConversationParticipant, ConversationSummary } from '../../core/models/models';
import { ConversationsService } from '../../core/services/conversations.service';

@Component({
  selector: 'app-dm-sidebar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dm-sidebar.component.html',
  styleUrls: ['./dm-sidebar.component.css'],
})
export class DmSidebarComponent implements OnInit {
  conversations: ConversationSummary[] = [];
  loading = false;
  private readonly myId = localStorage.getItem('userId') ?? '';

  @Output() openChat = new EventEmitter<string>(); // emits conversationId

  constructor(private convos: ConversationsService) {}

  ngOnInit(): void {
    this.fetchConversations();
  }

  fetchConversations(): void {
    this.loading = true;
    this.convos.list().subscribe({
      next: (convos) => {
        this.conversations = convos;
        this.loading = false;
      },
      error: (err) => {
        console.error('[DmSidebar] list failed', err);
        this.loading = false;
      },
    });
  }

  open(convo: ConversationSummary): void {
    if (!convo.conversationId) {
      console.error('[DmSidebar] conversation has no conversationId', convo);
      return;
    }
    this.openChat.emit(convo.conversationId);
  }

  // For one-on-one chats, pick the other participant
  getOtherParticipant(convo: ConversationSummary): ConversationParticipant | undefined {
    return convo.participants.find((p) => p.id !== this.myId) ?? convo.participants[0];
  }

  initial(p?: ConversationParticipant): string {
    return (p?.name?.trim()?.[0] ?? '?').toUpperCase();
  }

  trackById(_: number, c: ConversationSummary): string {
    return c.conversationId;
  }
}