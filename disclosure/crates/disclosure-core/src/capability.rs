//! Hardware capability system: what each platform can run. Presets stay portable;
//! unsupported features are bypassed, limited ones run with the platform's limits.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Feature {
    FmPm,
    RingMod,
    Granular,
    Modal,
    Chaos,
    SpectralFft,
    Mutation,
    Reverb,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Support {
    Full,
    /// Runs with reduced resources (see [`Limits`]).
    Limited,
    /// Bypassed: the engine passes its input through (or outputs silence if it is a generator).
    Unsupported,
}

/// Resource limits engines must respect on a platform.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_sample_rate: u32,
    pub max_grains: u16,
    pub grain_buffer_samples: u32,
    pub max_modes: u16,
    pub delay_memory_samples: u32,
    pub reverb_memory_samples: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct Platform {
    pub name: &'static str,
    pub limits: Limits,
    table: [(Feature, Support); 8],
}

use Feature::*;
use Support::*;

impl Platform {
    pub const DESKTOP: Platform = Platform {
        name: "desktop",
        limits: Limits {
            max_sample_rate: 192_000,
            max_grains: 256,
            grain_buffer_samples: 48_000 * 20,
            max_modes: 64,
            delay_memory_samples: 48_000 * 10,
            reverb_memory_samples: 48_000 * 4,
        },
        table: [
            (FmPm, Full), (RingMod, Full), (Granular, Full), (Modal, Full),
            (Chaos, Full), (SpectralFft, Full), (Mutation, Full), (Reverb, Full),
        ],
    };

    /// ESP32-C3: 160 MHz RV32IMC, no FPU, ~400 KB SRAM, no PSRAM.
    pub const ESP32C3: Platform = Platform {
        name: "esp32c3",
        limits: Limits {
            max_sample_rate: 32_000,
            max_grains: 8,
            grain_buffer_samples: 32_000, // 1 s of Q15 = 64 KB
            max_modes: 8,
            delay_memory_samples: 16_000,
            reverb_memory_samples: 8_000,
        },
        table: [
            (FmPm, Full), (RingMod, Full), (Granular, Limited), (Modal, Full),
            (Chaos, Limited), (SpectralFft, Unsupported), (Mutation, Full), (Reverb, Limited),
        ],
    };

    pub const ALL: [Platform; 2] = [Platform::DESKTOP, Platform::ESP32C3];

    pub fn by_name(name: &str) -> Option<Platform> {
        Self::ALL.into_iter().find(|p| p.name == name)
    }

    pub fn support(&self, f: Feature) -> Support {
        self.table.iter().find(|(g, _)| *g == f).map(|(_, s)| *s).unwrap_or(Unsupported)
    }
}
