// Reviewed prelaunch attempts. Never classify future purchases by identity or price.
const prelaunch = new Set([
  1023, 1024, 1025, 1026, 1048, 1051, 1053, 1054, 1055, 1056,
  1057, 1059, 1060, 1061, 1062, 1063, 1064, 1065, 1066
].map(id => 'LTG-' + id));

export const isPrelaunch = order => prelaunch.has(order.order_code);
export const ordersForView = (all, includeTests) => includeTests ? all :
  all.filter(order => !isPrelaunch(order) || order.payment_status !== 'pending_payment');
