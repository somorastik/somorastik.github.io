# cool-whip-clone: hardware and panel definitions (for later)

Kept from the owner's manual (2026-12-23) for a possible hardware version. The web build does not use these.

## Box contents
- Synth
- USB-C to USB-C cable (a USB-C power supply is optional)
- MIDI adapters: mini TRS to DIN, for MIDI in and MIDI out
- USB isolator
- Printed quick-start manual

## Rear connections
- **Power switch.** Holding Shift while switching on enters the bootloader (see Firmware below).
- **USB-C.** Class-compliant MIDI in and out, and also the power input. Works with Windows 10 or newer and macOS 10.9 or newer, on Apple Silicon or Intel.
- **Audio out.** Two 1/4" TS jacks, L and R/Mono. A plug in R/Mono alone carries the mono signal.
- **Headphones.** 3.5 mm stereo, the same signal as the audio out.
- Both outputs follow the Volume dial. The output is high level, so feed a line, aux or tape input, never a mic or phono input.
- **MIDI in and out.** Mini TRS jacks; DIN through the adapters.

## Front panel
- **Display.** Shows the parameter being edited in real time, plus menus. The highlighted field is shown inverted.
- **Select encoder.** Endless and pushable. Turn to move or change, press to confirm, edit or toggle. Shift + turn edits the highlighted field.
- **Buttons.** Red when active; Shift lights amber.
  - Presets
  - Edit; Shift + Edit = Init
  - Save; Shift + Save opens the save page
  - Settings; Shift + Settings = Info / Map CC / Mappings / MIDI monitor
  - Mods
  - Details (one per engine)
  - Arp/Seq; Shift + Arp/Seq enters Arp/Seq mode
  - Play, below the display; it lights on MIDI activity when the Activity LED setting is on
  - Shift: tap it to latch the panel in shift mode, tap again to release
- **Texture dials** (shift function in brackets)
  - Type (encoder)
  - Variation, Animate, Depth
  - Attack (Pitch), Decay, Sustain, Release
  - Ensemble Amount (Ensemble Type)
  - Volume (Pan)
- **Lines dials** (shift function in brackets)
  - Shape (the encoder chooses Saw or Pulse)
  - Variation (the encoder chooses Detune, Tremolo, Vibrato or PWM)
  - Attack (Pitch)
  - Decay (Trigger or Sustain)
  - Volume (Pan)
- **FX: three columns** (shift function in brackets)
  - Effect: type (encoder), Amount (Amount 2), Control (Control 2)
  - Shimmer: Amount (mode), Pitch (Pitch 2)
  - Reverb: Amount (pitch mod), Decay (colour)
- **Global dials**
  - Flavour
  - Volume, on the right. Shift + Volume = preset gain.
- **Pressing the Texture Decay and Release encoders together** sends MIDI panic.
- Cream-coloured printing marks the shift functions.

## Pot behaviour
- **Pickup.** If the parameter isn't on the display, the first small movement only shows it. Further movement changes it.
- **Relative mode.** The change follows the movement and converges on the knob position over time.
- **Absolute mode.** The value jumps to the knob position.

## Settings that exist only on hardware
- Display brightness
- LED brightness
- Activity LED on or off
- SysEx device ID 0–126 (127 = broadcast, receive only)
- MIDI out channel; CC out only for mapped dials

## Firmware update
1. Download the UF2 file.
2. With the power off, connect USB to a computer.
3. Hold Shift and switch on. The display shows "Bootloader / Waiting…" and the synth appears as a drive.
4. Copy the UF2 file to that drive and wait for "Ready".
5. Power-cycle. Don't switch off during the update.

## SysEx librarian
- Send the current sound or a range of sounds.
- Receive mode: incoming sounds go into empty slots, starting from a chosen slot.
- A desktop librarian app exists for backup.
