# MQTT broker tests

Tests are split by the mqtt-broker version they apply to.

| Folder | When to use | Constraint to apply |
| --- | --- | --- |
| `any/`       | Works on every mqtt-broker version | none |
| `v2/`       | Features added in mqtt-broker 2.x (e.g. cert rotation support) | `matchesVersion({ mqttBroker: '>=2.0.0' })` |

Add a new folder (e.g. `v3/`) when a new behaviour is gated by a version, and document the constraint here.

See `../../../docs/version-conditions.md` for the full guide.
