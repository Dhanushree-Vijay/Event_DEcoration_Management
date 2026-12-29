const ROLE_MODULES = {
  admin: ['customer', 'booking', 'package', 'hall', 'design', 'purchase', 'billing', 'waste', 'employee', 'task', 'performance', 'payroll', 'reports'],
  manager: ['customer', 'booking', 'package', 'design', 'purchase', 'billing', 'waste', 'employee', 'task', 'performance', 'reports'],
  employee: ['task', 'performance', 'payroll', 'package'],
  customer: []
};

function getAllowedModules(role) {
  return ROLE_MODULES[role] || [];
}

module.exports = { ROLE_MODULES, getAllowedModules };
