const { withGradleProperties } = require('expo/config-plugins');

// The 6 MB default is tight for very large galleries, and a full database would lose decisions.
module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => p.key !== 'AsyncStorage_db_size_in_MB');
    c.modResults.push({ type: 'property', key: 'AsyncStorage_db_size_in_MB', value: '64' });
    return c;
  });
