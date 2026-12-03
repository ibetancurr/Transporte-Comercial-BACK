import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { rethrowPrismaError } from './prisma-errors';

const messages = {
  conflict: 'Registro duplicado',
  notFound: 'Registro no encontrado',
};

describe('rethrowPrismaError', () => {
  it('traduce P2002 a ConflictException', () => {
    const error = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });

    expect(() => rethrowPrismaError(error, messages)).toThrow(ConflictException);
  });

  it('traduce P2025 a NotFoundException', () => {
    const error = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });

    expect(() => rethrowPrismaError(error, messages)).toThrow(NotFoundException);
  });
});
