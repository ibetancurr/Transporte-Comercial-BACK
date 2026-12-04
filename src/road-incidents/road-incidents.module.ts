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
  ParseUUIDPipe,
  OnModuleInit,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Request } from 'express';
import { CreateIncidentDto, IncidentStateDto } from './incident.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser, UserRole } from '../shared/types';
import { PrismaService } from '../database/prisma.service';
import { rethrowPrismaError } from '../database/prisma-errors';
import { INCIDENTES_INVIAS_SEED } from '../database/seeds/seed-incidentes';

@Injectable()
export class RoadIncidentsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    const count = await this.prisma.incident.count();
    if (count === 0) {
      await this.prisma.incident.createMany({
        data: INCIDENTES_INVIAS_SEED,
      });
    }
  }

  active() {
    return this.prisma.incident.findMany({
      where: { estado: 'activo' },
      orderBy: { fechaReporte: 'desc' },
    });
  }

  async create(dto: CreateIncidentDto) {
    try {
      return await this.prisma.incident.create({ data: dto });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'El identificador externo del incidente ya existe',
        notFound: 'Incidente no encontrado',
      });
    }
  }

  async updateState(id: string, estado: string) {
    try {
      return await this.prisma.incident.update({ where: { id }, data: { estado } });
    } catch (error) {
      rethrowPrismaError(error, {
        conflict: 'El identificador externo del incidente ya existe',
        notFound: 'Incidente no encontrado',
      });
    }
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
    const user = req.user as AuthenticatedUser;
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
    if ((req.user as AuthenticatedUser).rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol operador');
    }
  }
}

@Module({
  providers: [RoadIncidentsService],
  controllers: [RoadIncidentsController],
  exports: [RoadIncidentsService],
})
export class RoadIncidentsModule {}
