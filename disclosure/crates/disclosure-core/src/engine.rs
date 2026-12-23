//! Common interface every synthesis engine implements, so engines can be chained
//! (e.g. Oscillatory → Matter → Mutation) without knowing about each other.

use crate::capability::Feature;
use crate::fixed::Q31;
use crate::param::ParamInfo;

/// Largest block an engine must accept. Parameters and modulation update once per block.
pub const MAX_BLOCK: usize = 64;

pub trait Engine {
    /// Prepare for a sample rate. Called once before processing and on rate change.
    fn init(&mut self, sample_rate: u32);
    /// Clear all audio state (phases, delay lines, chaos states) to the deterministic start.
    fn reset(&mut self);
    /// Parameters, in index order. Every modulatable one is a modulation destination.
    fn params(&self) -> &'static [ParamInfo];
    /// Set a parameter by index, normalized 0 ..= ONE. Takes effect smoothly over the next block.
    fn set_param(&mut self, index: usize, value: Q31);
    fn param(&self, index: usize) -> Q31;
    /// Process one block (len ≤ MAX_BLOCK). Generators ignore `input`; processors read it.
    /// Must not allocate and must be deterministic.
    fn process(&mut self, input: &[Q31], output: &mut [Q31]);
    /// Which capability this engine needs, for the platform table.
    fn feature(&self) -> Feature;

    /// Find a parameter index by id.
    fn param_index(&self, id: &str) -> Option<usize> {
        self.params().iter().position(|p| p.id == id)
    }
}
