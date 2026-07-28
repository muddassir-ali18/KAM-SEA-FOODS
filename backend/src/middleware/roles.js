export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user?.role || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    next();
  };
}

export const requireAdmin = requireRoles('admin');
export const requireBusinessAccess = requireRoles('admin', 'sub_admin');

/** Staff may only read customers (for collection forms). */
export function blockStaffWrites(req, res, next) {
  if (req.user?.role === 'staff' && req.method !== 'GET') {
    return res.status(403).json({ message: 'Forbidden' });
  }
  next();
}
