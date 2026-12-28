#pragma once
#include <Arduino.h>

class LinkCore {
public:
  void begin(unsigned long baud = 115200);
  void update();
  bool ledState() const { return led_; }
private:
  // A bounded ASCII frame parser; no dynamic allocation.
  char line_[64];
  uint8_t used_ = 0;
  bool discard_ = false;
  bool led_ = false;
  void dispatch(char* line);
  void reply(const char* id, const __FlashStringHelper* result, const __FlashStringHelper* value);
};
extern LinkCore Link;
