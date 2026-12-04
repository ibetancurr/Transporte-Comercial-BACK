import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsLatitude,
  IsLongitude,
  IsNumber,
  Min,
  IsOptional,
  IsEnum,
  IsISO8601,
  IsArray,
  ValidateNested,
  IsInt,
  IsUUID,
  IsBoolean,
} from 'class-validator';
import { RouteStatus } from '../shared/types';

export class SegmentDto {
  @ApiProperty()
  @IsUUID() id: string;
  @ApiProperty()
  @IsInt() @Min(0) ordenSecuencia: number;
  @ApiProperty()
  @IsLatitude() origenLat: number;
  @ApiProperty()
  @IsLongitude() origenLon: number;
  @ApiProperty()
  @IsLatitude() destinoLat: number;
  @ApiProperty()
  @IsLongitude() destinoLon: number;
  @ApiProperty({ required: false })
  @IsOptional() @IsString() viaCodigo?: string;
  @ApiProperty()
  @IsNumber() @Min(0) distanciaKm: number;
  @ApiProperty()
  @IsNumber() @Min(0) tiempoBaseMin: number;
}

export class CreateRouteDto {
  @ApiProperty({ required: false })
  @IsOptional() @IsUUID() conductorId?: string;
  @ApiProperty({ required: false })
  @IsOptional() @IsString() codigoManifiesto?: string;
  @ApiProperty()
  @IsString() @IsNotEmpty() origenNombre: string;
  @ApiProperty()
  @IsLatitude() origenLat: number;
  @ApiProperty()
  @IsLongitude() origenLon: number;
  @ApiProperty()
  @IsString() @IsNotEmpty() destinoNombre: string;
  @ApiProperty()
  @IsLatitude() destinoLat: number;
  @ApiProperty()
  @IsLongitude() destinoLon: number;
  @ApiProperty()
  @IsISO8601() etaPactado: string;
  @ApiProperty()
  @IsNumber() @Min(0) distanciaTotalKm: number;
  @ApiProperty()
  @IsNumber() @Min(0) tiempoEstimadoBaseMin: number;
  @ApiProperty({ required: false })
  @IsOptional() @IsEnum(RouteStatus) estado?: RouteStatus;
  @ApiProperty({ type: () => [SegmentDto], required: false })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => SegmentDto) tramos?: SegmentDto[];
}

export class UpdateRouteStatusDto {
  @ApiProperty({ enum: RouteStatus })
  @IsEnum(RouteStatus)
  estado: RouteStatus;

  @ApiProperty({ required: false, description: 'Motivo u observación del cambio de estado' })
  @IsOptional()
  @IsString()
  motivo?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLatitude()
  latitud?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLongitude()
  longitud?: number;
}

export class SuspendRouteDto {
  @ApiProperty({
    description: 'Motivo obligatorio de la suspensión temporal en carretera (ej. derrumbe, falla_mecanica, descanso, autoridades)',
    example: 'derrumbe_bloqueo',
  })
  @IsString()
  @IsNotEmpty({ message: 'Debe indicar el motivo de la suspensión de la ruta' })
  motivo: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLatitude()
  latitud?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLongitude()
  longitud?: number;
}

export class CreatePodDto {
  @ApiProperty({ description: 'Firma digital del receptor codificada en Base64 o trazo SVG/Base64' })
  @IsString()
  @IsNotEmpty()
  firmaBase64: string;

  @ApiProperty({ example: 'Juan Pérez' })
  @IsString()
  @IsNotEmpty()
  nombreReceptor: string;

  @ApiProperty({ example: '1018456789' })
  @IsString()
  @IsNotEmpty()
  cedulaReceptor: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiProperty({ type: [String], required: false, default: [] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  fotosEvidencia?: string[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsISO8601()
  fechaHoraEntrega?: string;

  @ApiProperty({ example: 4.3014 })
  @IsLatitude()
  latitudEntrega: number;

  @ApiProperty({ example: -74.8061 })
  @IsLongitude()
  longitudEntrega: number;
}

export class CreateInspectionDto {
  @ApiProperty()
  @IsBoolean()
  frenos: boolean;

  @ApiProperty()
  @IsBoolean()
  nivelAceite: boolean;

  @ApiProperty()
  @IsBoolean()
  presionLlantas: boolean;

  @ApiProperty()
  @IsBoolean()
  luces: boolean;

  @ApiProperty()
  @IsBoolean()
  kitCarreteras: boolean;

  @ApiProperty()
  @IsBoolean()
  soatVigente: boolean;

  @ApiProperty({ required: false, example: '2027-06-30' })
  @IsOptional()
  @IsString()
  soatVencimiento?: string;

  @ApiProperty()
  @IsBoolean()
  revisionTecnicoMecanicaVigente: boolean;

  @ApiProperty({ required: false, example: '2027-08-15' })
  @IsOptional()
  @IsString()
  revisionTecnicoMecanicaVencimiento?: string;

  @ApiProperty({ description: 'Firma o confirmación de conformidad del conductor' })
  @IsString()
  @IsNotEmpty()
  firmaConformidadConductor: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsISO8601()
  fechaInspeccion?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  observaciones?: string;
}

export class CancelRouteDto {
  @ApiProperty({
    description: 'Motivo de cancelación del viaje por el operador',
    example: 'Solicitud del cliente o cambio logístico',
  })
  @IsString()
  @IsNotEmpty({ message: 'Debe indicar el motivo de la cancelación del viaje' })
  motivo: string;
}

export class ReassignRouteDto {
  @ApiProperty({ required: false, description: 'Nuevo conductor asignado a la ruta' })
  @IsOptional()
  @IsUUID()
  conductorId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  codigoManifiesto?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  origenNombre?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLatitude()
  origenLat?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLongitude()
  origenLon?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  destinoNombre?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLatitude()
  destinoLat?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsLongitude()
  destinoLon?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsISO8601()
  etaPactado?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  distanciaTotalKm?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  tiempoEstimadoBaseMin?: number;

  @ApiProperty({ required: false, enum: RouteStatus })
  @IsOptional()
  @IsEnum(RouteStatus)
  estado?: RouteStatus;

  @ApiProperty({ required: false, description: 'Motivo del cambio o reasignación del viaje' })
  @IsOptional()
  @IsString()
  motivo?: string;
}
