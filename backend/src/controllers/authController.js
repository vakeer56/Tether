import { getCurrentUser, loginUser, registerUser } from '../services/authService.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function register(req, res) {
  const result = await registerUser(req.body);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'User registered successfully',
    data: result,
  });
}

export async function login(req, res) {
  const result = await loginUser(req.body);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Login successful',
    data: result,
  });
}

export async function me(req, res) {
  const user = await getCurrentUser(req.user._id);
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Current user fetched successfully',
    data: { user },
  });
}
