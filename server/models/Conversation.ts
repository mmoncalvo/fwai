import { Column, DataType, Default, HasMany, Model, PrimaryKey, Table } from 'sequelize-typescript';
import type { BuyerProfile } from '../../shared/chat.js';
import { ChatMessage } from './ChatMessage.js';

/** Una conversación del chat público, con el perfil que el experto fue deduciendo. */
@Table({ tableName: 'conversations' })
export class Conversation extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;
  /** Secreto que guarda el navegador: solo quien lo tiene puede seguir la conversación. */
  @Column({ type: DataType.STRING, allowNull: false }) visitorToken!: string;
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: {} }) profile!: BuyerProfile;
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) recommendedWatchIds!: string[];
  @Column(DataType.STRING) title!: string | null;
  @Default('demo') @Column({ type: DataType.STRING, allowNull: false }) engine!: 'gemini' | 'claude' | 'ollama' | 'demo';

  @HasMany(() => ChatMessage, { onDelete: 'CASCADE' }) messages!: ChatMessage[];
}
