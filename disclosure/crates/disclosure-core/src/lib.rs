//! Disclosure DSP core.
//!
//! `no_std`, no `alloc` (so no heap anywhere), integer-only in the audio path because the
//! ESP32-C3 has no FPU. See `docs/NOTEBOOK.md` for the maths and conventions:
//! - Audio: [`Q31`] (saturating, symmetric range ±(2^31 − 1)).
//! - Phase: `u32` accumulator, 2^32 = one cycle.
//! - Control values inside engines: Q16 in `i32`/`i64` (65536 = 1.0).
//! - Parameters at the engine interface: normalized [`Q31`], 0 ..= [`Q31::ONE`].
#![cfg_attr(not(feature = "std"), no_std)]

pub mod capability;
pub mod engine;
pub mod engines;
pub mod fixed;
pub mod lut;
pub mod modulators;
pub mod param;
pub mod wave;

pub use capability::{Feature, Platform, Support};
pub use engine::{Engine, MAX_BLOCK};
pub use fixed::Q31;
pub use param::{Curve, ParamInfo};
