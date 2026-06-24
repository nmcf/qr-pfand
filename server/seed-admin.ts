import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const hash = await argon2.hash('securePassword123');
  
  const user = await prisma.user.upsert({
    where: { email: 'admin@festival.com' },
    update: { 
      passwordHash: hash, 
      role: 'ADMIN' 
    },
    create: {
      email: 'admin@festival.com',
      name: 'Event Director',
      passwordHash: hash,
      role: 'ADMIN',
    },
  });
  
  console.log('Successfully seeded native admin:', user.email);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
