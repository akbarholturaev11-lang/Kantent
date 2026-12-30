#include <ggml-backend.h>
// Only recognition modes emit a transcript.
#include <whisper.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <iostream>
#include <string>
#include <vector>

using Tokens = std::vector<whisper_token>;

#include "recognize.h"

// Timer for independently listened takes only. It cannot certify speech.
static void reference(whisper_context *ctx, whisper_state *, const whisper_token_data *,
                      int n, float *logits, void *opaque) {
    const auto &tokens = *static_cast<const Tokens *>(opaque);
    const int next = n < int(tokens.size()) ? tokens[n] : whisper_token_eot(ctx);
    std::fill(logits, logits + whisper_n_vocab(ctx), -INFINITY);
    logits[next] = 0;
}

int main(int argc, char **argv) {
    const bool beam = argc == 5 && std::string(argv[4]) == "--beam";
    const bool mixed = beam || (argc == 5 && std::string(argv[4]) == "--mixed");
    const bool asr = mixed || (argc == 5 && std::string(argv[4]) == "--recognize");
    if (argc != 4 && !asr) return 1;
    std::vector<float> pcm(16000 * 30);
    const auto count = fread(pcm.data(), sizeof(float), pcm.size(), stdin);
    if (count < 16000 || count == pcm.size()) return 2;
    ggml_backend_load_all();
    auto config = whisper_context_default_params();
    config.use_gpu = true;
    config.flash_attn = false;
    config.dtw_token_timestamps = true;
    config.dtw_aheads_preset = WHISPER_AHEADS_LARGE_V3_TURBO;
    auto *ctx = whisper_init_from_file_with_params(argv[1], config);
    if (!ctx) return 3;
    Tokens tokens(400);
    const std::string text = " " + std::string(argv[3]);
    const int size = whisper_tokenize(ctx, text.c_str(), tokens.data(), int(tokens.size()));
    if (size <= 0) return 4;
    tokens.resize(size);
    auto p = whisper_full_default_params(beam ? WHISPER_SAMPLING_BEAM_SEARCH : WHISPER_SAMPLING_GREEDY);
    p.language = argv[2];
    p.n_threads = 3;
    if (beam) p.beam_search.beam_size = 3;
    else p.greedy.best_of = 1;
    p.no_context = true;
    p.no_timestamps = true;
    p.single_segment = true;
    p.print_progress = p.print_realtime = p.print_timestamps = false;
    p.temperature_inc = 0;
    Context lex(ctx, tokens);
    lex.mixed = mixed;
    if (asr) {
        p.initial_prompt = argv[3];
        p.logits_filter_callback = recognize;
        p.logits_filter_callback_user_data = &lex;
    } else {
        p.logits_filter_callback = reference;
        p.logits_filter_callback_user_data = &tokens;
    }
    if (whisper_full(ctx, p, pcm.data(), int(count)) != 0) return 5;
    std::string decoded;
    int pos = 0, offset = 0;
    for (int i = 0; i < whisper_full_n_segments(ctx); ++i) {
        for (int j = 0; j < whisper_full_n_tokens(ctx, i); ++j) {
            auto token = whisper_full_get_token_data(ctx, i, j);
            if (token.id >= whisper_token_eot(ctx)) continue;
            if (!asr && (pos >= size || token.id != tokens[pos++])) return 6;
            std::string value = whisper_token_to_str(ctx, token.id);
            if (asr) decoded += value;
            else if (text.compare(offset, value.size(), value) != 0) return 7;
            offset += int(value.size());
            std::cout << offset << " " << token.t_dtw * 10 << "\n";
        }
    }
    whisper_free(ctx);
    if (asr) {
        std::cout << "ASR:" << decoded << "\n";
        return 0;
    }
    return pos == size && offset == int(text.size()) ? 0 : 8;
}
