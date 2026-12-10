import jwt from 'jsonwebtoken';

const ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || 'dev-access-secret';

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      username: user.username
    },
    ACCESS_TOKEN_SECRET,
    { expiresIn: '1h' }
  );
}

export function authHeader(user) {
  return { Authorization: `Bearer ${signAccessToken(user)}` };
}