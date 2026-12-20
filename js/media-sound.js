// The audio worklets of media.js: "media-sound" plays the blocks the page
// sends (one or two channels, interleaved) and says how many frames it
// has played; "media-listen" sends what a microphone hears, interleaved,
// in blocks of 1024 frames.
class NoxMediaSound extends AudioWorkletProcessor {
    constructor() {
        super();
        this.queue = [];
        this.at = 0;            // frames into the first block
        this.played = 0;
        this.calls = 0;
        this.port.onmessage = (e) => {
            if (e.data === "clear") {
                this.queue = [];
                this.at = 0;
            } else {
                this.queue.push(e.data);
            }
        };
    }

    process(inputs, outputs) {
        const out = outputs[0];
        const left = out[0];
        const right = out[1] ?? out[0];
        let i = 0;
        while (i < left.length && this.queue.length > 0) {
            const { channels, block } = this.queue[0];
            const frames = block.length / channels;
            const n = Math.min(left.length - i, frames - this.at);
            for (let k = 0; k < n; k++) {
                const f = (this.at + k) * channels;
                left[i + k] = block[f];
                right[i + k] = block[f + channels - 1];
            }
            i += n;
            this.at += n;
            if (this.at >= frames) {
                this.queue.shift();
                this.at = 0;
            }
        }
        // the rest stays silent: the page fell behind
        this.played += i;
        if (++this.calls % 8 === 0) this.port.postMessage(this.played);
        return true;
    }
}

registerProcessor("media-sound", NoxMediaSound);

class NoxMediaListen extends AudioWorkletProcessor {
    constructor(options) {
        super();
        this.channels = options.processorOptions?.channels ?? 1;
        this.block = new Float32Array(1024 * this.channels);
        this.at = 0;
    }

    process(inputs) {
        const input = inputs[0];
        if (!input || input.length === 0) return true;
        const frames = input[0].length;
        for (let i = 0; i < frames; i++) {
            for (let c = 0; c < this.channels; c++) {
                // a mono microphone fills both sides of a stereo block
                this.block[this.at * this.channels + c] = (input[c] ?? input[0])[i];
            }
            if (++this.at === 1024) {
                this.port.postMessage(this.block, [this.block.buffer]);
                this.block = new Float32Array(1024 * this.channels);
                this.at = 0;
            }
        }
        return true;
    }
}

registerProcessor("media-listen", NoxMediaListen);
