#pragma once
#include <set>
#include <unordered_map>

// Boost continuations of *heard* n-grams, irrespective of position. No token
// (including silence, a different word or end of text) is suppressed. Keep the
// start of a new word much less biased than its internal spelling.
struct Context {
    std::string text;
    bool mixed = false;
    std::vector<std::pair<size_t, whisper_token>> choices;

    Context(whisper_context *ctx, const Tokens &tokens) {
        std::unordered_map<std::string, int> ids;
        for (int i = 0; i < whisper_token_eot(ctx); ++i)
            ids.emplace(whisper_token_to_str(ctx, i), i);
        for (const auto id : tokens) {
            std::string value = whisper_token_to_str(ctx, id);
            choices.emplace_back(text.size(), id);
            // A continuation byte can be fused with the NEXT letter (e.g.
            // Tajik ҳ + о). Support both BPE spellings of the same bytes.
            size_t split = 0;
            while (split < value.size() && (value[split] & 0xc0) == 0x80) ++split;
            if (split && split < value.size()) {
                auto a = ids.find(value.substr(0, split)), b = ids.find(value.substr(split));
                if (a != ids.end() && b != ids.end()) {
                    choices.emplace_back(text.size(), a->second);
                    choices.emplace_back(text.size() + split, b->second);
                }
            }
            text += value;
        }
    }
};

static void recognize(whisper_context *ctx, whisper_state *, const whisper_token_data *heard,
                      int n, float *logits, void *opaque) {
    const auto &lex = *static_cast<const Context *>(opaque);
    std::set<int> next;
    std::string history;
    for (int k = 1; k <= std::min(n, lex.mixed ? 16 : 8); ++k) {
        history = whisper_token_to_str(ctx, heard[n - k].id) + history;
        // A suffix at the end of the script has no continuation. Backing
        // off to a common punctuation mark can loop the previous sentence.
        // Remove the bias and let the decoder hear silence or extra speech.
        if (k >= 3 && lex.text.size() >= history.size() &&
            !lex.text.compare(lex.text.size() - history.size(), history.size(), history))
            return;
        std::set<int> matches;
        for (auto [at, id] : lex.choices)
            if (at >= history.size() && !lex.text.compare(at - history.size(), history.size(), history))
                matches.insert(id);
        if (matches.empty()) break;
        next.swap(matches);
    }
    if (!n) next.insert(lex.choices.front().second);
    // A language change often starts with a standalone space token.
    // A longer suffix disambiguates the first words back in the host language.
    // Keep alternatives possible and require independent acoustic evidence.
    for (auto id : next)
        logits[id] += whisper_token_to_str(ctx, id)[0] == ' ' ? (lex.mixed ? 7.f : 4.f) : 10.f;
}
