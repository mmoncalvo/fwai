import { Column, DataType, Model, Table } from 'sequelize-typescript';

/**
 * Fragmento de la memoria semántica: una nota o un pedazo del texto de una fuente,
 * con su vector (embedding). El experto busca acá por significado.
 */
@Table({ tableName: 'knowledge_chunks', updatedAt: false })
export class KnowledgeChunk extends Model {
  @Column({ type: DataType.INTEGER, primaryKey: true, autoIncrement: true }) id!: number;
  @Column(DataType.UUID) sourceId!: string | null;
  @Column(DataType.UUID) noteId!: string | null;
  @Column({ type: DataType.TEXT, allowNull: false }) text!: string;
  @Column({ type: DataType.JSON, allowNull: false }) embedding!: number[];
  @Column({ type: DataType.STRING, allowNull: false }) model!: string;
}
