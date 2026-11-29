import { Column, DataType, Model, PrimaryKey, Table } from 'sequelize-typescript';

/** Configuración editable desde el admin (por ejemplo los criterios del experto). */
@Table({ tableName: 'app_settings' })
export class AppSetting extends Model {
  @PrimaryKey @Column(DataType.STRING) key!: string;
  @Column({ type: DataType.TEXT, allowNull: false }) value!: string;
}
