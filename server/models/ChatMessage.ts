import { BelongsTo, Column, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';
import { Conversation } from './Conversation.js';

@Table({ tableName: 'chat_messages' })
export class ChatMessage extends Model {
  @Column({ type: DataType.INTEGER, primaryKey: true, autoIncrement: true }) id!: number;
  @ForeignKey(() => Conversation) @Column({ type: DataType.UUID, allowNull: false }) conversationId!: string;
  @BelongsTo(() => Conversation, { onDelete: 'CASCADE' }) conversation!: Conversation;
  @Column({ type: DataType.STRING, allowNull: false }) role!: 'user' | 'assistant';
  @Column({ type: DataType.TEXT, allowNull: false }) content!: string;
  /** Relojes que se mostraron como tarjetas en esta respuesta. */
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) watchIds!: string[];
}
