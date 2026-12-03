import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@ApiTags('Sistema')
@Controller()
export class AppController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get('health')
  @ApiOperation({ summary: 'Verificar estado de salud de la API y conectividad con PostgreSQL' })
  async health() {
    const uptime = Number(process.uptime().toFixed(2));
    const timestamp = new Date().toISOString();

    try {
      await this.dataSource.query('SELECT 1');
      return {
        status: 'ok',
        uptime,
        timestamp,
        database: 'connected',
      };
    } catch (error) {
      throw new ServiceUnavailableException({
        status: 'error',
        uptime,
        timestamp,
        database: 'disconnected',
        detail: (error as Error).message,
      });
    }
  }
}
