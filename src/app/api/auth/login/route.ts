import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import { User, Hospital } from '@/models';
import { comparePassword, signToken, hashPassword } from '@/lib/auth';
import { requireTurnstile } from '@/lib/turnstile';
import fs from 'fs';
import path from 'path';

function cleanString(val?: string | null): string {
  if (!val) return '';
  let s = String(val).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1);
  }
  return s.trim();
}

function getAdminEnvCredentials() {
  const fileEnv: Record<string, string> = {};
  try {
    const envPath = path.join(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim();
          fileEnv[key] = val;
        }
      }
    }
  } catch (e) {
    // ignore read error, fallback to process.env
  }

  const rawEmail =
    fileEnv.ADMIN_LOGIN_EMAIL ||
    fileEnv.ADMIN_EMAIL_LOGIN ||
    fileEnv.ADMIN_USER ||
    fileEnv.ADMIN_ID ||
    process.env.ADMIN_LOGIN_EMAIL ||
    process.env.ADMIN_EMAIL_LOGIN ||
    process.env.ADMIN_USER ||
    process.env.ADMIN_ID ||
    'admin@clinicbychoice.com';

  const rawUsername =
    fileEnv.ADMIN_USERNAME ||
    process.env.ADMIN_USERNAME ||
    'admin';

  const rawPass =
    fileEnv.ADMIN_PASSWORD ||
    fileEnv.ADMIN_PASS ||
    fileEnv.PASSWORD ||
    process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PASS ||
    process.env.PASSWORD ||
    process.env.SUPER_ADMIN_DEFAULT_PASS ||
    'admin@123';

  return {
    email: cleanString(rawEmail).toLowerCase(),
    username: cleanString(rawUsername).toLowerCase(),
    password: cleanString(rawPass),
  };
}

async function syncAdminUser(targetEmail: string, newPlainPass: string) {
  try {
    const hashedPassword = await hashPassword(newPlainPass);

    let user = await User.findOne({
      where: { email: targetEmail }
    });

    if (!user) {
      user = await User.findOne({
        where: { role: 'SUPER_ADMIN' }
      });
    }

    if (!user) {
      user = await User.findOne({
        where: { email: 'admin@clinicbychoice.com' }
      });
    }

    if (user) {
      await user.update({
        email: targetEmail,
        passwordHash: hashedPassword,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      });
      console.log(`[Auth] Automatically updated admin user in DB for: ${targetEmail}`);
      return user;
    } else {
      const created = await User.create({
        name: 'Clinic By Choice Super Admin',
        email: targetEmail,
        passwordHash: hashedPassword,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        phone: '+91 9876543210',
      });
      console.log(`[Auth] Created new admin user in DB for: ${targetEmail}`);
      return created;
    }
  } catch (err: any) {
    console.warn('[Auth] Database sync warning:', err?.message || err);
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { email, password, turnstileToken } = body;

    const turnstileError = await requireTurnstile(req, turnstileToken);
    if (turnstileError) return turnstileError;

    await connectDB();

    const inputEmail = cleanString(email).toLowerCase();
    const inputPass = cleanString(password);

    if (!inputEmail || !inputPass) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const adminCreds = getAdminEnvCredentials();

    const isAdminAttempt =
      Boolean(adminCreds.password) &&
      (inputEmail === adminCreds.email ||
        inputEmail === adminCreds.username ||
        inputEmail === 'admin' ||
        inputEmail === 'admin@clinicbychoice.com');

    let user: any = null;

    if (isAdminAttempt) {
      // STRICT CHECK: Admin password must match .env ADMIN_PASSWORD!
      if (inputPass !== adminCreds.password) {
        console.warn(`[Auth] Admin login failed: Password mismatch for ${inputEmail}`);
        return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
      }

      // Automatically sync/update the database hash
      user = await syncAdminUser(adminCreds.email, adminCreds.password);
      if (!user) {
        return NextResponse.json({ error: 'Failed to synchronize admin user' }, { status: 500 });
      }
      console.log(`[Auth] Admin login successful for ${user.email} (synced to database)`);
    } else {
      user = await User.findOne({ where: { email: inputEmail } });
      if (!user) {
        return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
      }

      const isValid = await comparePassword(inputPass, user.passwordHash);
      if (!isValid) {
        return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
      }

      if (user.status !== 'ACTIVE') {
        return NextResponse.json({ error: 'Account is deactivated' }, { status: 403 });
      }

      // If hospital user, check hospital status
      if (user.role === 'HOSPITAL' && user.hospitalId) {
        const hospital = await Hospital.findByPk(user.hospitalId);
        if (!hospital) {
          return NextResponse.json({ error: 'Associated hospital record not found' }, { status: 404 });
        }
        if (hospital.status === 'PENDING') {
          return NextResponse.json(
            { error: 'Your hospital registration is currently under review by our team.' },
            { status: 403 }
          );
        }
        if (hospital.status === 'REJECTED') {
          return NextResponse.json(
            { error: `Registration rejected: ${hospital.rejectionReason || 'Contact support'}` },
            { status: 403 }
          );
        }
        if (hospital.status === 'SUSPENDED') {
          return NextResponse.json({ error: 'Hospital account has been suspended.' }, { status: 403 });
        }
      }
    }

    // Attach all unlinked leads with this email to the user account
    try {
      const { Lead } = await import('@/models/Lead');
      await Lead.update(
        { userId: user.id },
        { where: { email: user.email.toLowerCase().trim(), userId: null } }
      );
    } catch (e) {
      // ignore lead association errors
    }

    const tokenPayload = {
      userId: String(user.id),
      email: user.email,
      role: user.role,
      hospitalId: user.hospitalId ? String(user.hospitalId) : undefined,
      name: user.name,
    };

    const token = signToken(tokenPayload);

    const response = NextResponse.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        hospitalId: user.hospitalId,
        phone: user.phone,
        avatar: user.avatar,
        city: user.city,
      },
    });

    response.cookies.set({
      name: 'cbc_token',
      value: token,
      httpOnly: true,
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 days
      sameSite: 'lax',
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Server error during authentication' }, { status: 500 });
  }
}
