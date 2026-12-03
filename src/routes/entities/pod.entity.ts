import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { RouteEntity } from './route.entity';

@Entity('pruebas_entrega_pod')
export class PodEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  routeId: string;

  @ManyToOne(() => RouteEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'routeId' })
  route: RouteEntity;

  @Column('uuid')
  registradoPorId: string;

  @Column('text')
  firmaBase64: string;

  @Column({ type: 'varchar', length: 150 })
  nombreReceptor: string;

  @Column({ type: 'varchar', length: 50 })
  cedulaReceptor: string;

  @Column({ type: 'text', nullable: true })
  observaciones?: string;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  fotosEvidencia: string[];

  @Column('timestamptz')
  fechaHoraEntrega: Date;

  @Column('double precision')
  latitudEntrega: number;

  @Column('double precision')
  longitudEntrega: number;

  @CreateDateColumn({ type: 'timestamptz' })
  creadoEn: Date;
}
