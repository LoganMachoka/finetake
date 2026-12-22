/* eslint-disable prettier/prettier */
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SendConversationMessageDto {
  // Set from the route param in the controller, never trusted from the client
  @IsOptional()
  @IsString()
  conversationId?: string;

  // Optional: file-only messages have no text
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  content?: string;
}