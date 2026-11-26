/**
 * Crea (o actualiza la clave de) los Super Administradores reales de la bodega
 * y retira el usuario inicial genérico si todavía existe.
 *
 * Uso (desde apps/api):
 *   npx tsx src/db/create-superadmins.ts --kevin-pass="..." [--misslady-pass="..."]
 * Si no se indica la clave de Misslady, se genera una aleatoria y se muestra una sola vez.
 */
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { closeDatabase, getDb, initDatabase } from './cliente.js';
import { sessions, users } from './esquema.js';
import { hashPassword } from '../servicios/autenticacion.js';

function getArg(flag: string): string | undefined {
  const match = process.argv.find((a) => a.startsWith(`${flag}=`));
  return match ? match.slice(flag.length + 1) : undefined;
}

function randomPassword(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(12);
  const body = Array.from(bytes, (b) => letters[b % letters.length]).join('');
  return `${body}#7`;
}

async function main() {
  const kevinPass = getArg('--kevin-pass');
  if (!kevinPass || kevinPass.length < 8) {
    console.error('Falta --kevin-pass (mínimo 8 caracteres).');
    process.exit(1);
  }
  const missladyPass = getArg('--misslady-pass') ?? randomPassword();
  const generated = !getArg('--misslady-pass');

  await initDatabase();
  const db = getDb();

  const admins = [
    { username: 'kevin.mejia', fullName: 'Kevin Mejía', password: kevinPass },
    { username: 'misslady.sanchez', fullName: 'Misslady Sánchez', password: missladyPass },
  ];

  for (const a of admins) {
    const [existing] = await db.select().from(users).where(eq(users.username, a.username));
    if (existing) {
      await db
        .update(users)
        .set({ passwordHash: hashPassword(a.password), role: 'SUPER_ADMIN', isActive: true })
        .where(eq(users.id, existing.id));
    } else {
      await db.insert(users).values({
        username: a.username,
        fullName: a.fullName,
        email: null,
        passwordHash: hashPassword(a.password),
        role: 'SUPER_ADMIN',
        isActive: true,
      });
    }
  }

  const [initial] = await db.select().from(users).where(eq(users.username, 'administrador'));
  if (initial) {
    // La bitácora conserva sus movimientos, por eso se desactiva en lugar de borrarlo.
    await db.delete(sessions).where(eq(sessions.userId, initial.id));
    await db
      .update(users)
      .set({ isActive: false, passwordHash: hashPassword(randomPassword()) })
      .where(eq(users.id, initial.id));
  }

  console.log('Super Administradores listos: kevin.mejia, misslady.sanchez');
  if (generated) console.log(`Clave de Misslady Sánchez (anótela, no se vuelve a mostrar): ${missladyPass}`);
  await closeDatabase();
}

main().catch((err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
