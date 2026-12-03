import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('peajes_nacionales')
export class TollEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  nombrePeaje: string;

  @Column({ type: 'varchar', length: 180 })
  concesionVial: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  viaCodigo?: string;

  @Column('double precision')
  latitud: number;

  @Column('double precision')
  longitud: number;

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

  @UpdateDateColumn({ type: 'timestamptz' })
  actualizadoEn: Date;
}
