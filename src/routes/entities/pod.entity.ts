import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { RouteEntity } from './route.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('pruebas_entrega')
export class PodEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  routeId: string;

  @ManyToOne(() => RouteEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'routeId' })
  route: RouteEntity;

  @Column('uuid')
  usuarioId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'usuarioId' })
  usuario: UserEntity;

  @Column({ type: 'varchar', length: 150 })
  receptorNombre: string;

  @Column({ type: 'varchar', length: 40 })
  receptorCedula: string;

  @Column({ type: 'text' })
  firmaBase64: string;

  @Column({ type: 'text', nullable: true })
  observaciones?: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  fotografias: string[];

  @CreateDateColumn({ type: 'timestamptz', name: 'registrado_en' })
  registradoEn: Date;
}
