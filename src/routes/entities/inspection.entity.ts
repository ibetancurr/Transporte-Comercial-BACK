import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { RouteEntity } from './route.entity';
import { UserEntity } from '../../users/entities/user.entity';

@Entity('inspecciones_preoperacionales')
export class InspectionEntity {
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

  @Column({ type: 'boolean' })
  frenosOk: boolean;

  @Column({ type: 'boolean' })
  lucesOk: boolean;

  @Column({ type: 'boolean' })
  llantasOk: boolean;

  @Column({ type: 'boolean' })
  documentosOk: boolean;

  @Column({ type: 'boolean' })
  cargaAseguradaOk: boolean;

  @Column({ type: 'boolean', default: true })
  nivelFluidosOk: boolean;

  @Column({ type: 'boolean', default: true })
  kitCarreteraOk: boolean;

  @Column({ type: 'boolean' })
  aprobada: boolean;

  @Column({ type: 'text', nullable: true })
  observaciones?: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_inspeccion' })
  fechaInspeccion: Date;
}
