import {
  Module,
  Injectable,
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Req,
  UseGuards,
  ForbiddenException,
  NotFoundException,
  ParseUUIDPipe,
  OnModuleInit,
} from '@nestjs/common';
import { TypeOrmModule, InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { IncidentEntity } from './incident.entity';
import { CreateIncidentDto, IncidentStateDto } from './incident.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserEntity } from '../users/entities/user.entity';
import { UserRole } from '../shared/types';
import { INCIDENTES_INVIAS_SEED } from '../database/seeds/seed-incidentes';

@Injectable()
export class RoadIncidentsService implements OnModuleInit {
  constructor(@InjectRepository(IncidentEntity) private readonly incidents: Repository<IncidentEntity>) {}

  async onModuleInit() {
    try {
      const count = await this.incidents.count();
      if (count === 0) {
        await this.incidents.save(this.incidents.create(INCIDENTES_INVIAS_SEED));
      }
    } catch {
      // Evita fallos en entornos sin base de datos activa durante pruebas unitarias
    }
  }

  active() {
    return this.incidents.find({ where: { estado: 'activo' }, order: { fechaReporte: 'DESC' } });
  }

  create(dto: CreateIncidentDto) {
    return this.incidents.save(this.incidents.create(dto));
  }

  async updateState(id: string, estado: string) {
    const incident = await this.incidents.findOneBy({ id });
    if (!incident) throw new NotFoundException('Incidente no encontrado');
    incident.estado = estado;
    return this.incidents.save(incident);
  }
}

@ApiTags('Incidentes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('road-incidents')
class RoadIncidentsController {
  constructor(private readonly incidents: RoadIncidentsService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todos los incidentes viales activos en Colombia' })
  @ApiResponse({ status: 200, description: 'Lista de afectaciones viales vigentes' })
  list() {
    return this.incidents.active();
  }

  @Post()
  @ApiOperation({ summary: 'Registrar un nuevo incidente vial oficial (solo operador)' })
  @ApiResponse({ status: 201, description: 'Incidente creado exitosamente' })
  create(@Body() dto: CreateIncidentDto, @Req() req: Request) {
    this.requireOperator(req);
    return this.incidents.create(dto);
  }

  @Post('report')
  @ApiOperation({ summary: 'Reportar novedad en vía o alerta SOS desde cabina de conductor u operador' })
  @ApiResponse({ status: 201, description: 'Reporte vial registrado en el sistema' })
  driverReport(@Body() dto: CreateIncidentDto, @Req() req: Request) {
    const user = req.user as UserEntity;
    if (user.rol !== UserRole.DRIVER && user.rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol conductor u operador');
    }
    return this.incidents.create({
      ...dto,
      fuente: dto.fuente || `Reporte en vía (${user.nombre})`,
    });
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar estado de un incidente vial (activo/resuelto)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: IncidentStateDto, @Req() req: Request) {
    this.requireOperator(req);
    return this.incidents.updateState(id, dto.estado);
  }

  private requireOperator(req: Request) {
    if ((req.user as UserEntity).rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol operador');
    }
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([IncidentEntity])],
  providers: [RoadIncidentsService],
  controllers: [RoadIncidentsController],
  exports: [RoadIncidentsService],
})
export class RoadIncidentsModule {}
