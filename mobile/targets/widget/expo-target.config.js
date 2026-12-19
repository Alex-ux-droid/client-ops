// Віджет на головний екран iPhone (як у TickTick): зліва місяць, справа задачі на сьогодні.
// Нативний таргет (@bacons/apple-targets): зміна тут = нова збірка (підняти version в app.json), по повітрю не доходить.
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  name: 'ClientOpsWidget',
  displayName: 'Client Ops',
  bundleIdentifier: '.widget',
  deploymentTarget: '17.0',
  colors: {
    $widgetBackground: '#18191B',
    $accent: '#FFFFFF',
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
