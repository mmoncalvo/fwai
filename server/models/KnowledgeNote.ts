import { BelongsTo, Column, DataType, Default, ForeignKey, Model, PrimaryKey, Table } from 'sequelize-typescript';
import type { NoteTopic } from '../../shared/knowledge.js';
import { Source } from './Source.js';

/** Un dato o criterio que el experto aprendió de una fuente (o que se cargó a mano). */
@Table({ tableName: 'knowledge_notes' })
export class KnowledgeNote extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;
  @ForeignKey(() => Source) @Column(DataType.UUID) sourceId!: string | null;
  @BelongsTo(() => Source, { onDelete: 'CASCADE' }) source!: Source | null;
  @Column({ type: DataType.STRING, allowNull: false }) topic!: NoteTopic;
  @Column({ type: DataType.STRING, allowNull: false }) title!: string;
  @Column({ type: DataType.TEXT, allowNull: false }) content!: string;
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) brands!: string[];
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) tags!: string[];
}
