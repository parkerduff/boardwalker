import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined
}

function createPrismaClient() {
  const client = new PrismaClient({
    log:
      process.env.NODE_ENV === 'development'
        ? ['query', 'error', 'warn']
        : ['error'],
  })

  return client.$extends({
    name: 'softDelete',
    query: {
      tile: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findMany({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findFirst({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findUnique({ args, query }: { args: any; query: any }) {
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async count({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
      },
      board: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findMany({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findFirst({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async findUnique({ args, query }: { args: any; query: any }) {
          return query(args)
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        async count({ args, query }: { args: any; query: any }) {
          if (args.where?.deleted_at === undefined) {
            args.where = { ...args.where, deleted_at: null }
          }
          return query(args)
        },
      },
    },
  })
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

export const db = prisma
export default prisma
