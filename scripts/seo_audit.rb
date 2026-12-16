#!/usr/bin/env ruby
# frozen_string_literal: true

require "net/http"
require "uri"
require "json"

# Lightweight Ruby CLI utility for quick SEO header & meta tag inspection.
def inspect_url(raw_url)
  uri = URI.parse(raw_url)
  res = Net::HTTP.get_response(uri)
  body = res.body.to_s
  title = body[%r{<title[^>]*>(.*?)</title>}im, 1]&.strip || "(missing)"
  {
    url: raw_url,
    status: res.code.to_i,
    title: title,
    server: res["server"] || "unknown"
  }
end

if __FILE__ == $PROGRAM_NAME
  target = ARGV[0] || "https://example.com"
  puts JSON.pretty_generate(inspect_url(target))
end
