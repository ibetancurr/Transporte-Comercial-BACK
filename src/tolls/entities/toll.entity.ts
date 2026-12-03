import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('peajes')
export class TollEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  nombre: string;

  @Column({ type: 'varchar', length: 150 })
  concesion: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  viaCodigo?: string;

  @Column('double precision')
  latitud: number;

  @Column('double precision')
  longitud: number;

  @Column({ type: 'double precision', default: 10 })
  radioDeteccionKm: number;

  @Column('integer')
  tarifaCatI: number;

  @Column('integer')
  tarifaCatII: number;

  @Column('integer')
  tarifaCatIII: number;

  @Column('integer')
  tarifaCatIV: number;

  @Column('integer')
  tarifaCatV: number;

  @Column({ type: 'boolean', default: true })
  activo: boolean;

  @CreateDateColumn({ type: 'timestamptz', name: 'creado_en' })
  creadoEn: Date;
}
