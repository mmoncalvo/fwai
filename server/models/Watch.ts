import { Column, DataType, Default, Model, PrimaryKey, Table, Unique } from 'sequelize-typescript';
import type { BoxPapers, Movement, Segment, WatchCondition, WatchImage, WatchStatus, WatchStyle } from '../../shared/watches.js';
import { asNumber } from './decimal.js';

/** Un reloj del stock, con los datos que muestran los videos de dealers. */
@Table({ tableName: 'watches' })
export class Watch extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;
  @Unique @Column({ type: DataType.STRING, allowNull: false }) slug!: string;
  @Column({ type: DataType.STRING, allowNull: false }) brand!: string;
  @Column({ type: DataType.STRING, allowNull: false }) model!: string;
  @Column({ type: DataType.STRING, allowNull: false }) reference!: string;
  @Column(DataType.STRING) nickname!: string | null;
  @Column(DataType.STRING) caliber!: string | null;
  @Column({ type: DataType.STRING, allowNull: false }) movement!: Movement;
  @Column({ type: DataType.DECIMAL(5, 1), get(this: Watch) { return asNumber(this.getDataValue('caseSizeMm')); } }) caseSizeMm!: number | null;
  @Column({ type: DataType.STRING, allowNull: false }) caseMaterial!: string;
  @Column(DataType.STRING) dial!: string | null;
  @Column(DataType.STRING) strap!: string | null;
  @Column(DataType.INTEGER) waterResistanceM!: number | null;
  @Column(DataType.INTEGER) year!: number | null;
  @Column({ type: DataType.STRING, allowNull: false }) condition!: WatchCondition;
  @Column({ type: DataType.STRING, allowNull: false }) boxPapers!: BoxPapers;
  @Column({ type: DataType.INTEGER, allowNull: false }) priceUsd!: number;
  @Column({ type: DataType.STRING, allowNull: false }) segment!: Segment;
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) styles!: WatchStyle[];
  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: '' }) description!: string;
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) highlights!: string[];
  @Column({ type: DataType.JSON, allowNull: false, defaultValue: [] }) images!: WatchImage[];
  @Default('available') @Column({ type: DataType.STRING, allowNull: false }) status!: WatchStatus;
}
