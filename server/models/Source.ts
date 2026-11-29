import { Column, DataType, Default, HasMany, Model, PrimaryKey, Table } from 'sequelize-typescript';
import type { SourceKind, SourceStatus } from '../../shared/knowledge.js';
import { KnowledgeNote } from './KnowledgeNote.js';

/** Un video o post del que aprende el experto (la transcripción o el texto va en content). */
@Table({ tableName: 'sources' })
export class Source extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;
  @Column({ type: DataType.STRING, allowNull: false }) kind!: SourceKind;
  @Column({ type: DataType.STRING, allowNull: false }) title!: string;
  @Column(DataType.STRING) channel!: string | null;
  @Column(DataType.STRING) url!: string | null;
  @Column(DataType.DATEONLY) publishedAt!: string | null;
  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: '' }) content!: string;
  @Default('pending') @Column({ type: DataType.STRING, allowNull: false }) status!: SourceStatus;
  @Column(DataType.TEXT) error!: string | null;
  /** Contenido de prueba generado para el demo (no es una transcripción real). */
  @Default(false) @Column({ type: DataType.BOOLEAN, allowNull: false }) isDemo!: boolean;

  @HasMany(() => KnowledgeNote, { onDelete: 'CASCADE' }) notes!: KnowledgeNote[];
}
