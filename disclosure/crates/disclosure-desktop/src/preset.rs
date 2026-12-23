//! JSON presets in real units, portable between platforms.

use disclosure_core::Platform;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Preset {
    pub name: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub description: String,
    pub engine: String,
    #[serde(default = "default_sr")]
    pub sample_rate: u32,
    #[serde(default = "default_seconds")]
    pub seconds: f32,
    /// Parameter id → value in the parameter's real units (Hz, ratio, cycles, level, step).
    #[serde(default)]
    pub params: BTreeMap<String, f32>,
    /// Parameter id → [start, end] over the render, linear in normalized space.
    #[serde(default)]
    pub ramps: BTreeMap<String, [f32; 2]>,
}

fn default_sr() -> u32 {
    48_000
}
fn default_seconds() -> f32 {
    8.0
}

impl Preset {
    pub fn load(path: &Path) -> Result<Self, String> {
        let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
        serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))
    }

    pub fn file_stem(&self, platform: Platform) -> String {
        let s: String = self.name.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
        if platform.name == "desktop" { s } else { format!("{s}.{}", platform.name) }
    }
}
