import { Column, DataType, Default, Model, PrimaryKey, Table } from 'sequelize-typescript';
import type { Platform } from '../../shared/knowledge.js';

/** Un canal o cuenta pública que se lee cada tanto para sumar fuentes nuevas. */
@Table({ tableName: 'channels' })
export class Channel extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;
  @Column({ type: DataType.STRING, allowNull: false }) platform!: Platform;
  /** Lo que se cargó: @usuario o URL del canal. */
  @Column({ type: DataType.STRING, allowNull: false }) handle!: string;
  @Column(DataType.STRING) name!: string | null;
  /** En YouTube, el id del canal (UC…) que usa el feed público. */
  @Column(DataType.STRING) externalId!: string | null;
  @Default(true) @Column({ type: DataType.BOOLEAN, allowNull: false }) active!: boolean;
  @Column(DataType.DATE) lastSyncedAt!: Date | null;
  @Column(DataType.TEXT) lastResult!: string | null;
  @Column(DataType.TEXT) lastError!: string | null;
}
