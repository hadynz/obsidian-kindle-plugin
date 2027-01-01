// The Obsidian npm package ships types only. Use the test toolchain's YAML
// parser with string dates, as in Obsidian. This file never enters the plugin.
const yaml = require('js-yaml');
const options = { schema: yaml.JSON_SCHEMA };
module.exports = {
  parseYaml: (text) => yaml.safeLoad(text, options),
  stringifyYaml: (value) => yaml.safeDump(value, options),
};
