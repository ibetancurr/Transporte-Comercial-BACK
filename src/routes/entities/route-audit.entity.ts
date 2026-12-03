import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { RouteEntity } from './route.entity';
import { UserEntity } from '../../users/entities/user.entity';
import { RouteStatus } from '../../shared/types';

@Entity('auditoria_rutas')
export class RouteAuditEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  routeId: string;

  @ManyToOne(() => RouteEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'routeId' })
  route: RouteEntity;

  @Column({ type: 'uuid', nullable: true })
  usuarioId?: string;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'usuarioId' })
  usuario?: UserEntity;

  @Column({ type: 'enum', enum: RouteStatus, nullable: true })
  estadoAnterior?: RouteStatus;

  @Column({ type: 'enum', enum: RouteStatus })
  estadoNuevo: RouteStatus;

  @Column({ type: 'text', nullable: true })
  motivo?: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_cambio' })
  fechaCambio: Date;
}
