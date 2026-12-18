import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Organization } from '../models/Organization.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export async function registerUser({ name, email, password, organizationId }) {
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new AppError('Email is already registered', 409, 'EMAIL_IN_USE');
  }

  if (organizationId) {
    const org = await Organization.findById(organizationId);
    if (!org) {
      throw new AppError('Organization not found', 404, 'ORGANIZATION_NOT_FOUND');
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    email,
    passwordHash,
    role: 'member',
    organizationId: organizationId || null,
  });

  const populatedUser = await User.findById(user._id).populate('organizationId');
  const token = signToken(user);

  return { user: populatedUser, token };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email })
    .select('+passwordHash')
    .populate('organizationId');

  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const token = signToken(user);
  return { user, token };
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId).populate('organizationId');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  return user;
}
