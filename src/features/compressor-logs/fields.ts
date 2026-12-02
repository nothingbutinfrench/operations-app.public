export type CompressorMeasurement = {
  id: string;
  label: string;
  kind: "number" | "status";
};

export type CompressorEquipmentGroup = {
  id: string;
  label: string;
  measurements: CompressorMeasurement[];
};

const numeric = (id: string, label: string): CompressorMeasurement => ({ id, label, kind: "number" });
const status = (id: string, label: string): CompressorMeasurement => ({ id, label, kind: "status" });

export const compressorEquipmentGroups: CompressorEquipmentGroup[] = [
  {
    id: "rink_systems",
    label: "Rink Systems",
    measurements: [
      numeric("rink_1_setpoint", "Rink #1 Setpoint"),
      numeric("rink_2_setpoint", "Rink #2 Setpoint"),
      numeric("rink_1_slab_temp", "Rink #1 Slab Temp"),
      numeric("rink_2_slab_temp", "Rink #2 Slab Temp"),
      numeric("rink_1_cold_supply_return_temp", "Rink #1 Cold Supply/Return Temp"),
      numeric("rink_2_cold_supply_return_temp", "Rink #2 Cold Supply/Return Temp"),
      numeric("rink_1_warm_supply_return_temp", "Rink #1 Warm Supply/Return Temp"),
      numeric("rink_2_warm_supply_return_temp", "Rink #2 Warm Supply/Return Temp"),
    ],
  },
  ...Array.from({ length: 6 }, (_, index) => {
    const number = index + 1;
    return {
      id: `irp_compressor_${number}`,
      label: `IRP Compressor #${number}`,
      measurements: [
        status(`irp_compressor_${number}_status`, `IRP Compressor #${number} status color`),
        numeric(`irp_compressor_${number}_cold_supply_psi`, `Cold Supply PSI #${number}`),
        numeric(`irp_compressor_${number}_supply_temp`, "Supply Temp"),
        numeric(`irp_compressor_${number}_condenser_temp_in`, "Condenser Temp In"),
        numeric(`irp_compressor_${number}_condenser_temp_out`, "Condenser Temp Out"),
      ],
    };
  }),
  ...Array.from({ length: 3 }, (_, index) => {
    const number = index + 1;
    return {
      id: `cold_floor_pump_${number}`,
      label: `Cold Floor Pump #${number}`,
      measurements: [
        numeric(`cold_floor_pump_${number}_supply_temp`, `CP${number} Supply Temp`),
        numeric(`cold_floor_pump_${number}_supply_return_psi`, `CP${number} Supply/Return PSI`),
      ],
    };
  }),
  ...Array.from({ length: 3 }, (_, index) => {
    const number = index + 1;
    return {
      id: `warm_floor_pump_${number}`,
      label: `Warm Floor Pump #${number}`,
      measurements: [numeric(`warm_floor_pump_${number}_supply_return_psi`, "Supply/Return PSI")],
    };
  }),
  ...[
    { id: "building_heat_pump", label: "Building Heat Pump" },
    { id: "air_conditioning_pump", label: "Air Conditioning Pump" },
    { id: "heat_recovery_pump", label: "Heat Recovery Pump" },
  ].flatMap(({ id, label }) => [1, 2].map((number) => ({
    id: `${id}_${number}`,
    label: `${label} #${number}`,
    measurements: [
      numeric(`${id}_${number}_supply_temp`, "Supply Temp"),
      numeric(`${id}_${number}_supply_return_psi`, "Supply/Return PSI"),
    ],
  }))),
  {
    id: "cf_expansion_tank_1",
    label: "CF Expansion Tank #1",
    measurements: [
      numeric("cf_expansion_tank_1_level_percent", "Level %"),
      numeric("cf_expansion_tank_1_psi", "PSI"),
    ],
  },
  {
    id: "wf_expansion_tank_2",
    label: "WF Expansion Tank #2",
    measurements: [numeric("wf_expansion_tank_2_level_percent", "Level %")],
  },
  {
    id: "bac_expansion_tank_3",
    label: "BAC Expansion Tank #3",
    measurements: [
      numeric("bac_expansion_tank_3_level_percent", "Level %"),
      numeric("bac_expansion_tank_3_psi", "PSI"),
    ],
  },
];

export const originalCompressorFieldOrder = compressorEquipmentGroups.flatMap((group) =>
  group.measurements.map((measurement) => measurement.id),
);

export function mergeCompressorFieldOrder(savedOrder: unknown): string[] {
  if (!Array.isArray(savedOrder)) return originalCompressorFieldOrder;
  const knownIds = new Set(originalCompressorFieldOrder);
  const uniqueSavedIds = savedOrder.filter((id): id is string => typeof id === "string" && knownIds.has(id));
  return [...uniqueSavedIds, ...originalCompressorFieldOrder.filter((id) => !uniqueSavedIds.includes(id))];
}
