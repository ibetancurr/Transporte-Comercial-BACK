import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsString, IsNotEmpty, IsLatitude, IsLongitude, IsNumber, Min, IsOptional, IsEnum, IsISO8601, IsArray, ValidateNested, IsInt, IsUUID, IsBoolean } from 'class-validator';
import { RouteStatus, SuspensionReason } from '../shared/types';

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

export class CreatePodDto {
  @ApiProperty({ example: 'Carlos Méndez' })
  @IsString()
  @IsNotEmpty()
  receptorNombre: string;

  @ApiProperty({ example: '1020304050' })
  @IsString()
  @IsNotEmpty()
  receptorCedula: string;

  @ApiProperty({ description: 'Firma digital en formato base64' })
  @IsString()
  @IsNotEmpty()
  firmaBase64: string;

  @ApiProperty({ required: false, example: 'Mercancía recibida completa sin novedades' })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiProperty({ required: false, type: [String], description: 'Lista de fotografías de respaldo en base64 o URL' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  fotografias?: string[];
}

export class CreatePreInspectionDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  frenosOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  lucesOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  llantasOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  documentosOk: boolean;

  @ApiProperty({ example: true })
  @IsBoolean()
  cargaAseguradaOk: boolean;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  nivelFluidosOk?: boolean;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  kitCarreteraOk?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  observaciones?: string;
}

export class SuspendRouteDto {
  @ApiProperty({ enum: SuspensionReason, example: SuspensionReason.LANDSLIDE })
  @IsEnum(SuspensionReason)
  @IsNotEmpty()
  motivo: SuspensionReason;

  @ApiProperty({ required: false, example: 'Cierre preventivo en sector Chirajara' })
  @IsOptional()
  @IsString()
  observaciones?: string;
}
