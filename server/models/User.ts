import { Column, DataType, Default, DefaultScope, Model, PrimaryKey, Table, Unique } from 'sequelize-typescript';

/** Personas del equipo que entran al admin. El chat público no necesita cuenta. */
@DefaultScope(() => ({ attributes: { exclude: ['passwordHash'] } }))
@Table({ tableName: 'users' })
export class User extends Model {
  @PrimaryKey @Default(DataType.UUIDV4) @Column(DataType.UUID) id!: string;

  @Unique
  @Column({
    type: DataType.STRING,
    allowNull: false,
    set(this: User, v: string) {
      this.setDataValue('email', v.trim().toLowerCase());
    },
  })
  email!: string;

  @Column({ type: DataType.STRING, allowNull: false }) name!: string;
  @Column({ type: DataType.STRING, allowNull: false }) passwordHash!: string;
}
