import { Controller, Get, Logger } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PrismaService } from './database/prisma.service';

@ApiTags('Sistema y Monitoreo')
@Controller()
export class AppController {
  private readonly logger = new Logger(AppController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  @ApiOperation({ summary: 'Verificar estado de salud de la API y conectividad con PostgreSQL' })
  @ApiResponse({ status: 200, description: 'Reporte de salud del servicio y base de datos' })
  async checkHealth() {
    let database: 'connected' | 'disconnected' = 'disconnected';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'connected';
    } catch {
      this.logger.warn('La comprobación de salud no pudo consultar PostgreSQL');
      database = 'disconnected';
    }

    const uptimeSeconds = Math.round(process.uptime());

    return {
      status: database === 'connected' ? 'ok' : 'degraded',
      servicio: 'Transporte Colombia Backend API',
      uptime: Number(process.uptime().toFixed(2)),
      uptimeSeconds,
      database,
      timestamp: new Date().toISOString(),
      entorno: process.env.NODE_ENV || 'development',
    };
  }
}
