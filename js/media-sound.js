// The audio worklet of media.js: plays the blocks the page sends (one or
// two channels, interleaved), and says how many frames it has played.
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
