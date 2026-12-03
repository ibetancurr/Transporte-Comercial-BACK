import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { TruckCategory } from '../../shared/types';

export class WaypointDto {
  @ApiProperty({ example: 4.535 })
  @IsLatitude()
  latitud: number;

  @ApiProperty({ example: -74.385 })
  @IsLongitude()
  longitud: number;
}

export class EstimateTollsDto {
  @ApiProperty({ example: 4.711, description: 'Latitud de origen' })
  @IsLatitude()
  origenLat: number;

  @ApiProperty({ example: -74.0721, description: 'Longitud de origen' })
  @IsLongitude()
  origenLon: number;

  @ApiProperty({ example: 4.142, description: 'Latitud de destino' })
  @IsLatitude()
  destinoLat: number;

  @ApiProperty({ example: -73.6266, description: 'Longitud de destino' })
  @IsLongitude()
  destinoLon: number;

  @ApiProperty({ enum: TruckCategory, example: TruckCategory.C3 })
  @IsEnum(TruckCategory)
  categoriaCamion: TruckCategory;

  @ApiProperty({ required: false, default: 15, description: 'Radio de tolerancia respecto al corredor vial en km' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(50)
  radioCorredorKm?: number;

  @ApiProperty({ type: () => [WaypointDto], required: false })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WaypointDto)
  puntosIntermedios?: WaypointDto[];
}

export class CreateTollDto {
  @ApiProperty({ example: 'Peaje Boquerón I' })
  @IsString()
  @IsNotEmpty()
  nombre: string;

  @ApiProperty({ example: 'Coviandina' })
  @IsString()
  @IsNotEmpty()
  concesion: string;

  @ApiProperty({ required: false, example: '4006' })
  @IsOptional()
  @IsString()
  viaCodigo?: string;

  @ApiProperty({ example: 4.5453 })
  @IsLatitude()
  latitud: number;

  @ApiProperty({ example: -74.0419 })
  @IsLongitude()
  longitud: number;

  @ApiProperty({ required: false, default: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(50)
  radioDeteccionKm?: number;

  @ApiProperty({ example: 16200 })
  @IsInt()
  @Min(0)
  tarifaCatI: number;

  @ApiProperty({ example: 21500 })
  @IsInt()
  @Min(0)
  tarifaCatII: number;

  @ApiProperty({ example: 35800 })
  @IsInt()
  @Min(0)
  tarifaCatIII: number;

  @ApiProperty({ example: 51400 })
  @IsInt()
  @Min(0)
  tarifaCatIV: number;

  @ApiProperty({ example: 68900 })
  @IsInt()
  @Min(0)
  tarifaCatV: number;
}
