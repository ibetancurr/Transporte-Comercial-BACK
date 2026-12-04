import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

export function rethrowPrismaError(
  error: unknown,
  messages: { conflict: string; notFound: string },
): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw new ConflictException(messages.conflict);
    }
    if (error.code === 'P2025') {
      throw new NotFoundException(messages.notFound);
    }
  }

  throw error;
}
