import {
  Controller,
  ForbiddenException,
  Get,
  Module,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { TollEntity } from '../tolls/entities/toll.entity';
import { IncidentEntity } from '../road-incidents/incident.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserEntity } from '../users/entities/user.entity';
import { UserRole } from '../shared/types';
import { OfficialApisService } from './official-apis.service';

@ApiTags('APIs Oficiales Colombia')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('official-apis')
class OfficialApisController {
  constructor(private readonly officialApisService: OfficialApisService) {}

  @Get('status')
  @ApiOperation({ summary: 'Consultar estado de las APIs oficiales de Colombia (INVIAS, DITRA, IDEAM)' })
  @ApiResponse({ status: 200, description: 'Estado y último resultado de sincronización oficial' })
  status() {
    return this.officialApisService.getLastStatus();
  }

  @Post('sync')
  @ApiOperation({ summary: 'Sincronizar en vivo peajes INVIAS, estado de vías DITRA y alertas IDEAM (solo operador)' })
  @ApiResponse({ status: 201, description: 'Resumen de registros sincronizados desde Datos Abiertos Colombia' })
  sync(@Req() req: Request) {
    const user = req.user as UserEntity;
    if (user.rol !== UserRole.DISPATCHER) {
      throw new ForbiddenException('Se requiere rol operador para sincronizar APIs oficiales');
    }
    return this.officialApisService.syncAll();
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([TollEntity, IncidentEntity])],
  providers: [OfficialApisService],
  controllers: [OfficialApisController],
  exports: [OfficialApisService],
})
export class OfficialApisModule {}
