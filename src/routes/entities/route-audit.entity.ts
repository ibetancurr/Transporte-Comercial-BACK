import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { RouteEntity } from './route.entity';
import { RouteStatus } from '../../shared/types';

@Entity('rutas_auditoria')
export class RouteAuditEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  routeId: string;

  @ManyToOne(() => RouteEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'routeId' })
  route: RouteEntity;

  @Column('uuid')
  usuarioId: string;

  @Column({ type: 'enum', enum: RouteStatus })
  estadoAnterior: RouteStatus;

  @Column({ type: 'enum', enum: RouteStatus })
  estadoNuevo: RouteStatus;

  @Column({ type: 'text', nullable: true })
  motivo?: string;

  @Column({ type: 'double precision', nullable: true })
  latitud?: number;

  @Column({ type: 'double precision', nullable: true })
  longitud?: number;

  @CreateDateColumn({ type: 'timestamptz' })
  registradoEn: Date;
}
