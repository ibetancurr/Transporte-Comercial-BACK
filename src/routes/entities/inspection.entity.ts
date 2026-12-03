import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { RouteEntity } from './route.entity';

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
  conductorId: string;

  @Column('boolean')
  frenos: boolean;

  @Column('boolean')
  nivelAceite: boolean;

  @Column('boolean')
  presionLlantas: boolean;

  @Column('boolean')
  luces: boolean;

  @Column('boolean')
  kitCarreteras: boolean;

  @Column('boolean')
  soatVigente: boolean;

  @Column({ type: 'varchar', length: 40, nullable: true })
  soatVencimiento?: string;

  @Column('boolean')
  revisionTecnicoMecanicaVigente: boolean;

  @Column({ type: 'varchar', length: 40, nullable: true })
  revisionTecnicoMecanicaVencimiento?: string;

  @Column('text')
  firmaConformidadConductor: string;

  @Column('timestamptz')
  fechaInspeccion: Date;

  @Column({ type: 'text', nullable: true })
  observaciones?: string;

  @Column('boolean', { default: true })
  aprobada: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  creadoEn: Date;
}
